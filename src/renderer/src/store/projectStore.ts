import { nanoid } from 'nanoid'
import { create } from 'zustand'
import {
  CURRENT_SCHEMA_VERSION,
  type ArchLayer,
  type ArchPerspective,
  type ArchProjectFile,
  type AssetEntity,
  type CameraBookmark,
  type CanvasAnnotation,
  type CanvasView,
  type DirectorStep,
  type DynamicProperty,
  type EdgeTemplate,
  type PresentationScript,
  type RelationEntity,
  type ResourceTemplate,
  type ViewEdge,
  type ViewNode
} from '../../../shared/schema'
import type { RawDirectorScript } from '../../../shared/ipc-channels'
import { ARCH_LAYER_META, countAssetUsage, RELATION_CATEGORY_META } from '../lib/archMeta'
import {
  assignNodeToZone,
  DEFAULT_CONTAINER_SIZE,
  getNodeAbsolutePosition,
  getNodeSize,
  resolveContainerDrop
} from '../utils/canvasGeometry'
import type { LayoutNodeUpdate } from '../utils/autoLayout'

const MAX_HISTORY = 50
const EDIT_COALESCE_MS = 700

type PositionUpdate = Pick<ViewNode, 'id' | 'position'>
type DraggedNodeMeasurement = { id: string; measured?: Partial<NonNullable<ViewNode['size']>> }

function positionChanged(before: ViewNode['position'], after: ViewNode['position']): boolean {
  return before.x !== after.x || before.y !== after.y
}

function getMovedZones(before: CanvasView | undefined, after: CanvasView): Set<string> {
  const previous = new Map(before?.annotations?.map((item) => [item.id, item.position]))
  return new Set(
    (after.annotations ?? [])
      .filter((item) => {
        const position = previous.get(item.id)
        return item.groupsNodes && position && positionChanged(position, item.position)
      })
      .map((item) => item.id)
  )
}

export interface DeleteNodesOutcome {
  removedCount: number
  deletedAssets: Array<{ id: string; name: string }>
  detachedAssets: Array<{ id: string; name: string }>
}

export type DropExistingAssetResult =
  | { status: 'created'; assetId: string; viewNodeId: string }
  | { status: 'exists'; assetId: string; viewNodeId: string }
  | null

function createEmptyProject(): ArchProjectFile {
  const now = new Date().toISOString()
  const rootCanvasId = nanoid()
  const rootCanvas: CanvasView = {
    id: rootCanvasId,
    name: '主画布',
    nodes: [],
    edges: []
  }
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    projectId: nanoid(),
    name: '未命名方案',
    rootCanvasId,
    assets: {},
    relations: {},
    canvases: { [rootCanvasId]: rootCanvas },
    bookmarks: [],
    scripts: [],
    createdAt: now,
    updatedAt: now
  }
}

function cloneProperties(props: DynamicProperty[]): DynamicProperty[] {
  return props.map((item) => ({ ...item }))
}

function pushPast(past: ArchProjectFile[], snapshot: ArchProjectFile): ArchProjectFile[] {
  const next = [...past, snapshot]
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next
}

function buildIncrementedAssetName(baseName: string, existingNames: Set<string>): string {
  const trimmed = baseName.trim() || '新建资源'
  const numMatch = trimmed.match(/^(.*?)(\d+)$/)
  if (numMatch) {
    const prefix = numMatch[1]
    const digits = numMatch[2]
    let num = Number.parseInt(digits, 10) + 1
    let candidate = `${prefix}${String(num).padStart(digits.length, '0')}`
    while (existingNames.has(candidate)) {
      num += 1
      candidate = `${prefix}${String(num).padStart(digits.length, '0')}`
    }
    return candidate
  }
  let suffix = 2
  let candidate = `${trimmed} ${suffix}`
  while (existingNames.has(candidate)) {
    suffix += 1
    candidate = `${trimmed} ${suffix}`
  }
  return candidate
}

type ResilienceConfig = Pick<ArchProjectFile, 'executiveOverview' | 'drills'>

interface ProjectState {
  updateResilienceConfig: (patch: Partial<ResilienceConfig>) => void
  project: ArchProjectFile
  activeCanvasId: string
  currentProjectId: string | null
  currentCategoryId: string | null
  filePath: string | null
  isDirty: boolean
  isSaving: boolean
  lastSavedAt: string | null
  past: ArchProjectFile[]
  future: ArchProjectFile[]
  dragSnapshot: ArchProjectFile | null
  lastEditMeta: { key: string; timestamp: number } | null

  newProject: () => void
  loadProject: (project: ArchProjectFile, filePath: string) => void
  loadLibraryProject: (project: ArchProjectFile, categoryId?: string | null) => void
  setSaving: (saving: boolean) => void
  markLibrarySaved: (savedAt: string) => void
  markSaved: (filePath: string, suggestedName?: string) => void
  renameProject: (name: string) => void
  setActiveCanvasId: (canvasId: string) => void

  createAssetFromTemplateAndDrop: (
    template: ResourceTemplate,
    position: { x: number; y: number }
  ) => { assetId: string; viewNodeId: string }
  createBlankAssetAndDrop: (position: { x: number; y: number }) => {
    assetId: string
    viewNodeId: string
  }
  createAssetByLayerAndDrop: (
    layer: ArchLayer,
    position: { x: number; y: number },
    name?: string
  ) => { assetId: string; viewNodeId: string }
  duplicateAssetsAndDrop: (
    items: Array<{ assetId: string; position: { x: number; y: number } }>
  ) => Array<{ assetId: string; viewNodeId: string }>
  dropExistingAsset: (
    assetId: string,
    position: { x: number; y: number }
  ) => DropExistingAssetResult
  updateAsset: (
    assetId: string,
    patch: Partial<Omit<AssetEntity, 'id' | 'createdAt'>>,
    options?: { recordHistory?: boolean }
  ) => void
  batchUpdateAssetLayer: (assetIds: string[], layer: ArchLayer) => void
  toggleAssetContainer: (assetId: string, isContainer: boolean) => void
  linkAssetToTemplate: (
    assetId: string,
    template: ResourceTemplate,
    mode: 'provenance-only' | 'fill-missing'
  ) => void
  ensureChildCanvas: (assetId: string) => string

  beginNodeDrag: () => void
  moveViewNodes: (updates: PositionUpdate[], zoneUpdates?: PositionUpdate[]) => void
  batchMoveViewNodes: (updates: Array<{ id: string; position: { x: number; y: number } }>) => void
  resizeViewNode: (
    viewNodeId: string,
    rect: { x?: number; y?: number; width: number; height: number },
    commitHistory?: boolean
  ) => void
  finalizeNodeDrag: (draggedViewNodeId: string, measurements?: DraggedNodeMeasurement[]) => void
  endNodeDrag: (measurements?: DraggedNodeMeasurement[]) => void
  applyCanvasLayout: (canvasId: string, updates: LayoutNodeUpdate[]) => void
  setCanvasViewport: (canvasId: string, viewport: { x: number; y: number; zoom: number }) => void
  addAnnotation: (kind: 'zone' | 'note', position: { x: number; y: number }) => string
  updateAnnotation: (
    annotationId: string,
    patch: Partial<Omit<CanvasAnnotation, 'id'>>,
    options?: { recordHistory?: boolean }
  ) => void
  deleteAnnotation: (annotationId: string) => void
  savePerspective: (perspective: ArchPerspective) => void
  deletePerspective: (id: string) => void
  applyGeneratedTopology: (
    payload: ResilienceConfig & {
      assets: AssetEntity[]
      relations: RelationEntity[]
      annotations?: CanvasAnnotation[]
      mode: 'append' | 'replace'
    }
  ) => void

  connectViewNodes: (params: {
    sourceViewNodeId: string
    targetViewNodeId: string
    sourceHandle?: string
    targetHandle?: string
  }) => { relationId: string; viewEdgeId: string } | null
  reconnectViewEdge: (
    viewEdgeId: string,
    connection: Pick<
      ViewEdge,
      'sourceViewNodeId' | 'targetViewNodeId' | 'sourceHandle' | 'targetHandle'
    >
  ) => string | null
  applyEdgeTemplate: (relationId: string, template: EdgeTemplate) => void
  updateRelation: (
    relationId: string,
    patch: Partial<Omit<RelationEntity, 'id'>>,
    options?: { recordHistory?: boolean }
  ) => void
  deleteViewEdges: (viewEdgeIds: string[]) => number

  deleteViewNodes: (viewNodeIds: string[]) => DeleteNodesOutcome
  purgeAssets: (assetIds: string[], viewNodeIds?: string[]) => void

  addBookmark: (bookmark: CameraBookmark) => void
  updateBookmark: (id: string, patch: Partial<Omit<CameraBookmark, 'id'>>) => void
  deleteBookmark: (id: string) => void
  reorderBookmarks: (ids: string[]) => void

  addScript: (script: PresentationScript, generated?: RawDirectorScript) => void
  createManualScript: (name?: string) => PresentationScript
  appendDirectorStep: (
    scriptId: string,
    step: Omit<DirectorStep, 'id' | 'order'>
  ) => DirectorStep | null
  convertBookmarksToScript: (name?: string) => PresentationScript | null
  updateScript: (
    scriptId: string,
    patch: Partial<Omit<PresentationScript, 'id' | 'createdAt'>>
  ) => void
  deleteScript: (scriptId: string) => void
  updateDirectorStep: (
    scriptId: string,
    stepId: string,
    patch: Partial<Omit<DirectorStep, 'id'>>
  ) => void
  deleteDirectorStep: (scriptId: string, stepId: string) => void
  reorderDirectorSteps: (scriptId: string, stepIds: string[]) => void

  undo: () => void
  redo: () => void
}

const initialProject = createEmptyProject()

export const useProjectStore = create<ProjectState>((set, get) => ({
  project: initialProject,
  activeCanvasId: initialProject.rootCanvasId,
  currentProjectId: null,
  currentCategoryId: null,
  filePath: null,
  isDirty: false,
  isSaving: false,
  lastSavedAt: null,
  past: [],
  future: [],
  dragSnapshot: null,
  lastEditMeta: null,

  newProject: () => {
    const fresh = createEmptyProject()
    set({
      project: fresh,
      activeCanvasId: fresh.rootCanvasId,
      currentProjectId: null,
      currentCategoryId: null,
      filePath: null,
      isDirty: false,
      isSaving: false,
      lastSavedAt: null,
      past: [],
      future: [],
      dragSnapshot: null,
      lastEditMeta: null
    })
  },

  loadProject: (project, filePath) => {
    set({
      project,
      activeCanvasId: project.canvases[project.rootCanvasId]
        ? project.rootCanvasId
        : Object.keys(project.canvases)[0],
      currentProjectId: null,
      currentCategoryId: null,
      filePath,
      isDirty: false,
      isSaving: false,
      lastSavedAt: null,
      past: [],
      future: [],
      dragSnapshot: null,
      lastEditMeta: null
    })
  },

  loadLibraryProject: (project, categoryId) => {
    set({
      project,
      activeCanvasId: project.canvases[project.rootCanvasId]
        ? project.rootCanvasId
        : Object.keys(project.canvases)[0],
      currentProjectId: project.projectId,
      currentCategoryId: categoryId ?? null,
      filePath: null,
      isDirty: false,
      isSaving: false,
      lastSavedAt: project.updatedAt,
      past: [],
      future: [],
      dragSnapshot: null,
      lastEditMeta: null
    })
  },

  setSaving: (isSaving) => set({ isSaving }),

  markLibrarySaved: (savedAt) =>
    set({
      isDirty: false,
      isSaving: false,
      lastSavedAt: savedAt
    }),

  markSaved: (filePath, suggestedName) => {
    set((state) => {
      const nextName =
        state.project.name === '未命名方案' && suggestedName ? suggestedName : state.project.name
      return {
        filePath,
        isDirty: false,
        project:
          nextName !== state.project.name
            ? { ...state.project, name: nextName, updatedAt: new Date().toISOString() }
            : state.project
      }
    })
  },

  renameProject: (name) => {
    const trimmed = name.trim()
    if (!trimmed) return
    set((state) => {
      if (state.project.name === trimmed) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          name: trimmed,
          updatedAt: new Date().toISOString()
        }
      }
    })
  },

  setActiveCanvasId: (canvasId) => {
    set((state) => {
      if (!state.project.canvases[canvasId]) return state
      return { activeCanvasId: canvasId }
    })
  },

  createAssetFromTemplateAndDrop: (template, position) => {
    const now = new Date().toISOString()
    const assetId = nanoid()
    const viewNodeId = nanoid()
    const newAsset: AssetEntity = {
      id: assetId,
      name: template.name,
      layer: template.layer,
      summary: template.summary,
      properties: cloneProperties(template.defaultProperties),
      visibleKeys: template.defaultVisibleKeys.slice(0, 3),
      iconKey: template.iconKey,
      model3dPreset: template.model3dPreset,
      isContainer: template.isContainerByDefault,
      provenance: {
        templateId: template.id,
        templateName: template.name,
        linkedAt: now
      },
      createdAt: now,
      updatedAt: now
    }
    const newNode: ViewNode = {
      id: viewNodeId,
      assetId,
      position: { x: Math.round(position.x), y: Math.round(position.y) },
      size: template.isContainerByDefault ? { ...DEFAULT_CONTAINER_SIZE } : undefined
    }

    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      if (!canvas) return state

      let nextNodes = [...canvas.nodes, newNode]
      let nextAssets: Record<string, AssetEntity> = {
        ...state.project.assets,
        [assetId]: newAsset
      }

      if (!newAsset.isContainer) {
        const resolution = resolveContainerDrop(viewNodeId, nextNodes, nextAssets)
        if (resolution.kind === 'attach') {
          nextNodes = nextNodes.map((node) => {
            if (node.id === viewNodeId) {
              return {
                ...node,
                parentViewNodeId: resolution.parentViewNodeId,
                position: resolution.relativePosition
              }
            }
            if (node.id === resolution.parentViewNodeId && resolution.expandedParentSize) {
              return { ...node, size: resolution.expandedParentSize }
            }
            return node
          })
          nextAssets = {
            ...nextAssets,
            [assetId]: {
              ...nextAssets[assetId],
              deployedOnAssetId: resolution.parentAssetId
            }
          }
        }
      }

      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          assets: nextAssets,
          canvases: {
            ...state.project.canvases,
            [canvas.id]: {
              ...canvas,
              nodes: nextNodes.map((node) =>
                node.id === viewNodeId
                  ? assignNodeToZone(node, canvas.annotations, getNodeSize(node, newAsset))
                  : node
              )
            }
          }
        }
      }
    })

    return { assetId, viewNodeId }
  },

  createBlankAssetAndDrop: (position) => {
    const now = new Date().toISOString()
    const assetId = nanoid()
    const viewNodeId = nanoid()
    const newAsset: AssetEntity = {
      id: assetId,
      name: '新建资源',
      layer: 'application',
      summary: '',
      properties: [],
      visibleKeys: [],
      model3dPreset: 'service_box',
      createdAt: now,
      updatedAt: now
    }
    const newNode: ViewNode = {
      id: viewNodeId,
      assetId,
      position: { x: Math.round(position.x), y: Math.round(position.y) }
    }

    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      if (!canvas) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          assets: {
            ...state.project.assets,
            [assetId]: newAsset
          },
          canvases: {
            ...state.project.canvases,
            [canvas.id]: {
              ...canvas,
              nodes: [
                ...canvas.nodes,
                assignNodeToZone(newNode, canvas.annotations, getNodeSize(newNode, newAsset))
              ]
            }
          }
        }
      }
    })

    return { assetId, viewNodeId }
  },

  createAssetByLayerAndDrop: (layer, position, name) => {
    const now = new Date().toISOString()
    const assetId = nanoid()
    const viewNodeId = nanoid()
    const meta = ARCH_LAYER_META[layer]
    const existingNames = new Set(Object.values(get().project.assets).map((item) => item.name))
    const resolvedName = name?.trim() || buildIncrementedAssetName(meta.shortLabel, existingNames)
    const newAsset: AssetEntity = {
      id: assetId,
      name: resolvedName,
      layer,
      summary: '',
      properties: [],
      visibleKeys: [],
      model3dPreset: meta.defaultModel3d,
      createdAt: now,
      updatedAt: now
    }
    const newNode: ViewNode = {
      id: viewNodeId,
      assetId,
      position: { x: Math.round(position.x), y: Math.round(position.y) }
    }

    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      if (!canvas) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          assets: {
            ...state.project.assets,
            [assetId]: newAsset
          },
          canvases: {
            ...state.project.canvases,
            [canvas.id]: {
              ...canvas,
              nodes: [
                ...canvas.nodes,
                assignNodeToZone(newNode, canvas.annotations, getNodeSize(newNode, newAsset))
              ]
            }
          }
        }
      }
    })

    return { assetId, viewNodeId }
  },

  duplicateAssetsAndDrop: (items) => {
    const state = get()
    const canvas = state.project.canvases[state.activeCanvasId]
    if (!canvas || items.length === 0) return []

    const now = new Date().toISOString()
    const existingNames = new Set(Object.values(state.project.assets).map((item) => item.name))
    const createdAssets: Record<string, AssetEntity> = {}
    const createdNodes: ViewNode[] = []
    const result: Array<{ assetId: string; viewNodeId: string }> = []

    for (const item of items) {
      const source = state.project.assets[item.assetId]
      if (!source) continue
      const newAssetId = nanoid()
      const newViewNodeId = nanoid()
      const nextName = buildIncrementedAssetName(source.name, existingNames)
      existingNames.add(nextName)

      createdAssets[newAssetId] = {
        ...source,
        id: newAssetId,
        name: nextName,
        properties: cloneProperties(source.properties),
        visibleKeys: [...source.visibleKeys],
        childCanvasId: undefined,
        deployedOnAssetId: undefined,
        createdAt: now,
        updatedAt: now
      }
      createdNodes.push({
        id: newViewNodeId,
        assetId: newAssetId,
        position: { x: Math.round(item.position.x), y: Math.round(item.position.y) },
        size: source.isContainer ? { ...DEFAULT_CONTAINER_SIZE } : undefined
      })
      result.push({ assetId: newAssetId, viewNodeId: newViewNodeId })
    }

    if (createdNodes.length === 0) return []

    set((current) => {
      const currentCanvas = current.project.canvases[current.activeCanvasId]
      if (!currentCanvas) return current
      return {
        past: pushPast(current.past, current.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...current.project,
          updatedAt: now,
          assets: {
            ...current.project.assets,
            ...createdAssets
          },
          canvases: {
            ...current.project.canvases,
            [currentCanvas.id]: {
              ...currentCanvas,
              nodes: [
                ...currentCanvas.nodes,
                ...createdNodes.map((node) =>
                  assignNodeToZone(
                    node,
                    currentCanvas.annotations,
                    getNodeSize(node, createdAssets[node.assetId])
                  )
                )
              ]
            }
          }
        }
      }
    })

    return result
  },

  dropExistingAsset: (assetId, position) => {
    const state = get()
    const asset = state.project.assets[assetId]
    const canvas = state.project.canvases[state.activeCanvasId]
    if (!asset || !canvas) return null

    const existingNode = canvas.nodes.find((node) => node.assetId === assetId)
    if (existingNode) {
      return { status: 'exists', assetId, viewNodeId: existingNode.id }
    }

    const now = new Date().toISOString()
    const viewNodeId = nanoid()
    const newNode: ViewNode = {
      id: viewNodeId,
      assetId,
      position: { x: Math.round(position.x), y: Math.round(position.y) },
      size: asset.isContainer ? { ...DEFAULT_CONTAINER_SIZE } : undefined
    }

    set((current) => {
      const currentCanvas = current.project.canvases[current.activeCanvasId]
      if (!currentCanvas) return current

      let nextNodes = [...currentCanvas.nodes, newNode]
      let nextAssets = current.project.assets

      if (!asset.isContainer) {
        const resolution = resolveContainerDrop(viewNodeId, nextNodes, nextAssets)
        if (resolution.kind === 'attach') {
          nextNodes = nextNodes.map((node) => {
            if (node.id === viewNodeId) {
              return {
                ...node,
                parentViewNodeId: resolution.parentViewNodeId,
                position: resolution.relativePosition
              }
            }
            if (node.id === resolution.parentViewNodeId && resolution.expandedParentSize) {
              return { ...node, size: resolution.expandedParentSize }
            }
            return node
          })
          const targetAsset = nextAssets[assetId]
          if (targetAsset && targetAsset.deployedOnAssetId !== resolution.parentAssetId) {
            nextAssets = {
              ...nextAssets,
              [assetId]: {
                ...targetAsset,
                deployedOnAssetId: resolution.parentAssetId,
                updatedAt: now
              }
            }
          }
        }
      }

      return {
        past: pushPast(current.past, current.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...current.project,
          updatedAt: now,
          assets: nextAssets,
          canvases: {
            ...current.project.canvases,
            [currentCanvas.id]: {
              ...currentCanvas,
              nodes: nextNodes.map((node) =>
                node.id === viewNodeId
                  ? assignNodeToZone(node, currentCanvas.annotations, getNodeSize(node, asset))
                  : node
              )
            }
          }
        }
      }
    })

    return { status: 'created', assetId, viewNodeId }
  },

  updateAsset: (assetId, patch, options) => {
    const now = new Date().toISOString()
    const nowMs = Date.now()
    set((state) => {
      const current = state.project.assets[assetId]
      if (!current) return state

      const nextAsset: AssetEntity = {
        ...current,
        ...patch,
        visibleKeys: (patch.visibleKeys ?? current.visibleKeys).slice(0, 3),
        properties: patch.properties ? cloneProperties(patch.properties) : current.properties,
        updatedAt: now
      }

      const editKey = `asset:${assetId}`
      const shouldCoalesce =
        options?.recordHistory === false ||
        (state.lastEditMeta?.key === editKey &&
          nowMs - state.lastEditMeta.timestamp < EDIT_COALESCE_MS)

      return {
        past: shouldCoalesce ? state.past : pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: { key: editKey, timestamp: nowMs },
        project: {
          ...state.project,
          updatedAt: now,
          assets: {
            ...state.project.assets,
            [assetId]: nextAsset
          }
        }
      }
    })
  },

  batchUpdateAssetLayer: (assetIds, layer) => {
    const uniqueIds = Array.from(new Set(assetIds))
    if (uniqueIds.length === 0) return
    const now = new Date().toISOString()
    set((state) => {
      const nextAssets = { ...state.project.assets }
      let changed = false
      for (const id of uniqueIds) {
        const asset = nextAssets[id]
        if (!asset || asset.layer === layer) continue
        const wasDefaultModel = asset.model3dPreset === ARCH_LAYER_META[asset.layer].defaultModel3d
        nextAssets[id] = {
          ...asset,
          layer,
          model3dPreset: wasDefaultModel
            ? ARCH_LAYER_META[layer].defaultModel3d
            : asset.model3dPreset,
          updatedAt: now
        }
        changed = true
      }
      if (!changed) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          assets: nextAssets
        }
      }
    })
  },

  toggleAssetContainer: (assetId, isContainer) => {
    const now = new Date().toISOString()
    set((state) => {
      const asset = state.project.assets[assetId]
      if (!asset || Boolean(asset.isContainer) === isContainer) return state

      const nextAssets: Record<string, AssetEntity> = {
        ...state.project.assets,
        [assetId]: {
          ...asset,
          isContainer,
          model3dPreset: isContainer
            ? asset.model3dPreset === 'service_box'
              ? 'container_zone'
              : asset.model3dPreset
            : asset.model3dPreset,
          updatedAt: now
        }
      }

      const nextCanvases: Record<string, CanvasView> = {}
      for (const [canvasId, canvas] of Object.entries(state.project.canvases)) {
        const containerNodeIds = new Set(
          canvas.nodes.filter((node) => node.assetId === assetId).map((node) => node.id)
        )
        if (containerNodeIds.size === 0) {
          nextCanvases[canvasId] = canvas
          continue
        }

        const nodeMap = new Map(canvas.nodes.map((node) => [node.id, node]))
        const nextNodes = canvas.nodes.map((node) => {
          if (isContainer) {
            if (node.assetId === assetId && !node.size) {
              return { ...node, size: { ...DEFAULT_CONTAINER_SIZE } }
            }
            return node
          }
          if (node.parentViewNodeId && containerNodeIds.has(node.parentViewNodeId)) {
            const abs = getNodeAbsolutePosition(node.id, nodeMap)
            const childAsset = nextAssets[node.assetId]
            if (childAsset && childAsset.deployedOnAssetId === assetId) {
              nextAssets[node.assetId] = {
                ...childAsset,
                deployedOnAssetId: undefined,
                updatedAt: now
              }
            }
            return {
              ...node,
              parentViewNodeId: undefined,
              position: { x: Math.round(abs.x), y: Math.round(abs.y) }
            }
          }
          return node
        })

        nextCanvases[canvasId] = { ...canvas, nodes: nextNodes }
      }

      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          assets: nextAssets,
          canvases: nextCanvases
        }
      }
    })
  },

  linkAssetToTemplate: (assetId, template, mode) => {
    const now = new Date().toISOString()
    set((state) => {
      const current = state.project.assets[assetId]
      if (!current) return state

      let nextProperties = current.properties
      if (mode === 'fill-missing') {
        const existingKeys = new Set(current.properties.map((item) => item.key))
        const missing = template.defaultProperties
          .filter((item) => !existingKeys.has(item.key))
          .map((item) => ({ ...item }))
        nextProperties = [...current.properties, ...missing]
      }

      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          assets: {
            ...state.project.assets,
            [assetId]: {
              ...current,
              properties: nextProperties,
              provenance: {
                templateId: template.id,
                templateName: template.name,
                linkedAt: now
              },
              updatedAt: now
            }
          }
        }
      }
    })
  },

  ensureChildCanvas: (assetId) => {
    const state = get()
    const asset = state.project.assets[assetId]
    if (!asset) return state.activeCanvasId
    if (asset.childCanvasId && state.project.canvases[asset.childCanvasId]) {
      return asset.childCanvasId
    }

    const now = new Date().toISOString()
    const newCanvasId = nanoid()
    const newCanvas: CanvasView = {
      id: newCanvasId,
      name: `${asset.name} 内部架构`,
      parentAssetId: assetId,
      nodes: [],
      edges: []
    }

    set((current) => {
      const currentAsset = current.project.assets[assetId]
      if (!currentAsset) return current
      return {
        past: pushPast(current.past, current.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...current.project,
          updatedAt: now,
          assets: {
            ...current.project.assets,
            [assetId]: {
              ...currentAsset,
              childCanvasId: newCanvasId,
              updatedAt: now
            }
          },
          canvases: {
            ...current.project.canvases,
            [newCanvasId]: newCanvas
          }
        }
      }
    })

    return newCanvasId
  },

  beginNodeDrag: () => {
    set((state) => ({
      dragSnapshot: state.dragSnapshot ?? state.project
    }))
  },

  moveViewNodes: (updates, zoneUpdates = []) => {
    if (updates.length === 0 && zoneUpdates.length === 0) return
    const posById = new Map(updates.map((item) => [item.id, item.position]))
    const zonePositions = new Map(zoneUpdates.map((item) => [item.id, item.position]))
    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      if (!canvas) return state
      const zoneDeltas = new Map<string, ViewNode['position']>()
      const annotations = zonePositions.size
        ? canvas.annotations?.map((item) => {
            const next = zonePositions.get(item.id)
            if (!next || item.kind !== 'zone' || !item.groupsNodes) return item
            const position = { x: Math.round(next.x), y: Math.round(next.y) }
            if (!positionChanged(item.position, position)) return item
            zoneDeltas.set(item.id, {
              x: position.x - item.position.x,
              y: position.y - item.position.y
            })
            return { ...item, position }
          })
        : canvas.annotations
      let changed = zoneDeltas.size > 0
      const nextNodes = canvas.nodes.map((node) => {
        // Nested nodes already follow their container. A selected member receives the frame delta once.
        const delta =
          !node.parentViewNodeId && node.zoneAnnotationId
            ? zoneDeltas.get(node.zoneAnnotationId)
            : undefined
        const nextPos = delta
          ? { x: node.position.x + delta.x, y: node.position.y + delta.y }
          : posById.get(node.id)
        if (!nextPos || !positionChanged(node.position, nextPos)) return node
        changed = true
        return { ...node, position: nextPos }
      })
      if (!changed) return state
      const commit = zoneDeltas.size > 0 && !state.dragSnapshot
      return {
        ...(commit
          ? {
              past: pushPast(state.past, state.project),
              future: [],
              isDirty: true,
              lastEditMeta: null
            }
          : {}),
        project: {
          ...state.project,
          ...(commit ? { updatedAt: new Date().toISOString() } : {}),
          canvases: {
            ...state.project.canvases,
            [canvas.id]: { ...canvas, nodes: nextNodes, annotations }
          }
        }
      }
    })
  },

  batchMoveViewNodes: (updates) => {
    if (updates.length === 0) return
    const now = new Date().toISOString()
    const updateMap = new Map(updates.map((u) => [u.id, u.position]))
    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      if (!canvas) return state
      let changed = false
      const nextNodes = canvas.nodes.map((node) => {
        const nextPos = updateMap.get(node.id)
        if (!nextPos) return node
        const rounded = { x: Math.round(nextPos.x), y: Math.round(nextPos.y) }
        if (node.position.x === rounded.x && node.position.y === rounded.y) return node
        changed = true
        return { ...node, position: rounded }
      })
      if (!changed) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          canvases: {
            ...state.project.canvases,
            [canvas.id]: { ...canvas, nodes: nextNodes }
          }
        }
      }
    })
  },

  resizeViewNode: (viewNodeId, rect, commitHistory = false) => {
    const now = new Date().toISOString()
    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      if (!canvas) return state

      const nextNodes = canvas.nodes.map((node) => {
        if (node.id !== viewNodeId) return node
        return {
          ...node,
          position:
            rect.x !== undefined && rect.y !== undefined
              ? { x: Math.round(rect.x), y: Math.round(rect.y) }
              : node.position,
          size: { width: Math.round(rect.width), height: Math.round(rect.height) }
        }
      })

      const nextProject: ArchProjectFile = {
        ...state.project,
        updatedAt: now,
        canvases: {
          ...state.project.canvases,
          [canvas.id]: { ...canvas, nodes: nextNodes }
        }
      }

      if (!commitHistory) {
        return { project: nextProject }
      }

      const baseSnapshot = state.dragSnapshot ?? state.project
      return {
        past: pushPast(state.past, baseSnapshot),
        future: [],
        dragSnapshot: null,
        isDirty: true,
        lastEditMeta: null,
        project: nextProject
      }
    })
  },

  finalizeNodeDrag: (draggedViewNodeId, measurements = []) => {
    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      if (!canvas) {
        return { dragSnapshot: null }
      }

      const draggedNode = canvas.nodes.find((item) => item.id === draggedViewNodeId)
      if (!draggedNode) {
        return { dragSnapshot: null }
      }

      const resolution = resolveContainerDrop(draggedViewNodeId, canvas.nodes, state.project.assets)
      const now = new Date().toISOString()
      let nextNodes = canvas.nodes
      let nextAssets = state.project.assets
      let reparented = false

      if (resolution.kind === 'attach') {
        reparented = true
        nextNodes = canvas.nodes.map((node) => {
          if (node.id === draggedViewNodeId) {
            return {
              ...node,
              parentViewNodeId: resolution.parentViewNodeId,
              position: resolution.relativePosition
            }
          }
          if (node.id === resolution.parentViewNodeId && resolution.expandedParentSize) {
            return { ...node, size: resolution.expandedParentSize }
          }
          return node
        })

        const childAsset = nextAssets[draggedNode.assetId]
        if (childAsset && childAsset.deployedOnAssetId !== resolution.parentAssetId) {
          nextAssets = {
            ...nextAssets,
            [childAsset.id]: {
              ...childAsset,
              deployedOnAssetId: resolution.parentAssetId,
              updatedAt: now
            }
          }
        }
      } else if (resolution.kind === 'detach') {
        reparented = true
        nextNodes = canvas.nodes.map((node) => {
          if (node.id === draggedViewNodeId) {
            return {
              ...node,
              parentViewNodeId: undefined,
              position: resolution.absolutePosition
            }
          }
          return node
        })

        const childAsset = nextAssets[draggedNode.assetId]
        if (
          childAsset &&
          (!resolution.oldParentAssetId ||
            childAsset.deployedOnAssetId === resolution.oldParentAssetId)
        ) {
          nextAssets = {
            ...nextAssets,
            [childAsset.id]: {
              ...childAsset,
              deployedOnAssetId: undefined,
              updatedAt: now
            }
          }
        }
      }

      const beforeCanvas = state.dragSnapshot?.canvases[state.activeCanvasId]
      const beforeNodes = new Map(beforeCanvas?.nodes.map((node) => [node.id, node]))
      const movedZones = getMovedZones(beforeCanvas, canvas)
      const sizes = new Map(measurements.map(({ id, measured }) => [id, measured]))
      nextNodes = nextNodes.map((node) => {
        const before = beforeNodes.get(node.id)
        if (
          node.zoneAnnotationId &&
          movedZones.has(node.zoneAnnotationId) &&
          !node.parentViewNodeId
        ) {
          return node
        }
        if (
          node.id !== draggedViewNodeId &&
          (!before || !positionChanged(before.position, node.position))
        ) {
          return node
        }
        const fallback = getNodeSize(node, nextAssets[node.assetId])
        const measured = sizes.get(node.id)
        return assignNodeToZone(node, canvas.annotations, {
          width: measured?.width ?? fallback.width,
          height: measured?.height ?? fallback.height
        })
      })
      const moved =
        movedZones.size > 0 ||
        nextNodes.some((afterNode) => {
          const beforeNode = beforeNodes.get(afterNode.id)
          return (
            beforeNode &&
            (positionChanged(beforeNode.position, afterNode.position) ||
              beforeNode.parentViewNodeId !== afterNode.parentViewNodeId ||
              beforeNode.zoneAnnotationId !== afterNode.zoneAnnotationId)
          )
        })

      if (!moved && !reparented) {
        return { dragSnapshot: null }
      }

      return {
        past: pushPast(state.past, state.dragSnapshot ?? state.project),
        future: [],
        dragSnapshot: null,
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          assets: nextAssets,
          canvases: {
            ...state.project.canvases,
            [canvas.id]: {
              ...canvas,
              nodes: nextNodes
            }
          }
        }
      }
    })
  },

  endNodeDrag: (measurements = []) => {
    set((state) => {
      if (!state.dragSnapshot) return state
      const beforeCanvas = state.dragSnapshot.canvases[state.activeCanvasId]
      const afterCanvas = state.project.canvases[state.activeCanvasId]
      if (!beforeCanvas || !afterCanvas) return { dragSnapshot: null }
      const movedZones = getMovedZones(beforeCanvas, afterCanvas)
      const moved =
        movedZones.size > 0 ||
        beforeCanvas.nodes.some((beforeNode, idx) => {
          const afterNode = afterCanvas.nodes[idx]
          return !afterNode || positionChanged(beforeNode.position, afterNode.position)
        })

      if (!moved) {
        return { dragSnapshot: null }
      }

      let nodes = afterCanvas.nodes
      if (movedZones.size > 0) {
        const zones = afterCanvas.annotations?.filter((item) => movedZones.has(item.id))
        const sizes = new Map(measurements.map(({ id, measured }) => [id, measured]))
        nodes = nodes.map((node) => {
          if (node.zoneAnnotationId || node.parentViewNodeId) return node
          const fallback = getNodeSize(node, state.project.assets[node.assetId])
          const measured = sizes.get(node.id)
          return assignNodeToZone(node, zones, {
            width: measured?.width ?? fallback.width,
            height: measured?.height ?? fallback.height
          })
        })
      }

      return {
        past: pushPast(state.past, state.dragSnapshot),
        future: [],
        dragSnapshot: null,
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: new Date().toISOString(),
          canvases: {
            ...state.project.canvases,
            [afterCanvas.id]: { ...afterCanvas, nodes }
          }
        }
      }
    })
  },

  applyCanvasLayout: (canvasId, updates) => {
    if (updates.length === 0) return
    const updateMap = new Map(updates.map((item) => [item.id, item]))
    const now = new Date().toISOString()

    set((state) => {
      const canvas = state.project.canvases[canvasId]
      if (!canvas) return state
      const nextNodes = canvas.nodes.map((node) => {
        const laid = updateMap.get(node.id)
        if (!laid) return node
        return {
          ...node,
          position: laid.position,
          size: laid.size ?? node.size
        }
      })

      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          canvases: {
            ...state.project.canvases,
            [canvasId]: {
              ...canvas,
              nodes: nextNodes
            }
          }
        }
      }
    })
  },

  setCanvasViewport: (canvasId, viewport) => {
    set((state) => {
      const canvas = state.project.canvases[canvasId]
      if (!canvas) return state
      const current = canvas.viewport
      if (current?.x === viewport.x && current.y === viewport.y && current.zoom === viewport.zoom) {
        return state
      }
      return {
        project: {
          ...state.project,
          canvases: {
            ...state.project.canvases,
            [canvasId]: {
              ...canvas,
              viewport
            }
          }
        }
      }
    })
  },

  connectViewNodes: ({ sourceViewNodeId, targetViewNodeId, sourceHandle, targetHandle }) => {
    const state = get()
    const canvas = state.project.canvases[state.activeCanvasId]
    if (!canvas || sourceViewNodeId === targetViewNodeId) return null

    const srcNode = canvas.nodes.find((item) => item.id === sourceViewNodeId)
    const dstNode = canvas.nodes.find((item) => item.id === targetViewNodeId)
    if (!srcNode || !dstNode) return null

    const now = new Date().toISOString()
    const relationId = nanoid()
    const viewEdgeId = nanoid()
    const defaultMeta = RELATION_CATEGORY_META.rpc_api

    const newRelation: RelationEntity = {
      id: relationId,
      sourceAssetId: srcNode.assetId,
      targetAssetId: dstNode.assetId,
      category: 'rpc_api',
      direction: 'unidirectional',
      shortLabel: '调用',
      properties: [],
      lineStyle: defaultMeta.defaultLineStyle,
      color: defaultMeta.defaultColor
    }

    const newEdge: ViewEdge = {
      id: viewEdgeId,
      relationId,
      sourceViewNodeId,
      targetViewNodeId,
      sourceHandle,
      targetHandle
    }

    set((current) => {
      const currentCanvas = current.project.canvases[current.activeCanvasId]
      if (!currentCanvas) return current
      return {
        past: pushPast(current.past, current.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...current.project,
          updatedAt: now,
          relations: {
            ...current.project.relations,
            [relationId]: newRelation
          },
          canvases: {
            ...current.project.canvases,
            [currentCanvas.id]: {
              ...currentCanvas,
              edges: [...currentCanvas.edges, newEdge]
            }
          }
        }
      }
    })

    return { relationId, viewEdgeId }
  },

  reconnectViewEdge: (viewEdgeId, connection) => {
    const state = get()
    const canvas = state.project.canvases[state.activeCanvasId]
    const edge = canvas?.edges.find((item) => item.id === viewEdgeId)
    if (!canvas || !edge || connection.sourceViewNodeId === connection.targetViewNodeId) return null

    const srcNode = canvas.nodes.find((item) => item.id === connection.sourceViewNodeId)
    const dstNode = canvas.nodes.find((item) => item.id === connection.targetViewNodeId)
    const relation = state.project.relations[edge.relationId]
    if (!srcNode || !dstNode || !relation) return null

    if (
      edge.sourceViewNodeId === connection.sourceViewNodeId &&
      edge.targetViewNodeId === connection.targetViewNodeId &&
      (edge.sourceHandle ?? 'bottom') === (connection.sourceHandle ?? 'bottom') &&
      (edge.targetHandle ?? 'top') === (connection.targetHandle ?? 'top')
    ) {
      return null
    }

    const endpointsChanged =
      relation.sourceAssetId !== srcNode.assetId || relation.targetAssetId !== dstNode.assetId
    const shared =
      endpointsChanged &&
      Object.values(state.project.canvases).some((view) =>
        view.edges.some(
          (item) =>
            item.relationId === relation.id && (view.id !== canvas.id || item.id !== viewEdgeId)
        )
      )
    const relationId = shared ? nanoid() : relation.id
    const relations = endpointsChanged
      ? {
          ...state.project.relations,
          [relationId]: {
            ...relation,
            id: relationId,
            sourceAssetId: srcNode.assetId,
            targetAssetId: dstNode.assetId
          }
        }
      : state.project.relations

    set({
      past: pushPast(state.past, state.project),
      future: [],
      isDirty: true,
      lastEditMeta: null,
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        relations,
        canvases: {
          ...state.project.canvases,
          [canvas.id]: {
            ...canvas,
            edges: canvas.edges.map((item) =>
              item.id === viewEdgeId ? { ...item, ...connection, relationId } : item
            )
          }
        }
      }
    })

    return relationId
  },

  applyEdgeTemplate: (relationId, template) => {
    const now = new Date().toISOString()
    set((state) => {
      const current = state.project.relations[relationId]
      if (!current) return state
      const fallbackColor = RELATION_CATEGORY_META[template.category].defaultColor
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          relations: {
            ...state.project.relations,
            [relationId]: {
              ...current,
              category: template.category,
              shortLabel: template.shortLabelPattern || template.name,
              properties: cloneProperties(template.defaultProperties),
              lineStyle: template.lineStyle,
              color: template.color ?? fallbackColor,
              provenanceTemplateId: template.id
            }
          }
        }
      }
    })
  },

  updateRelation: (relationId, patch, options) => {
    const now = new Date().toISOString()
    const nowMs = Date.now()
    set((state) => {
      const current = state.project.relations[relationId]
      if (!current) return state

      const nextRelation: RelationEntity = {
        ...current,
        ...patch,
        properties: patch.properties ? cloneProperties(patch.properties) : current.properties
      }

      const editKey = `relation:${relationId}`
      const shouldCoalesce =
        options?.recordHistory === false ||
        (state.lastEditMeta?.key === editKey &&
          nowMs - state.lastEditMeta.timestamp < EDIT_COALESCE_MS)

      return {
        past: shouldCoalesce ? state.past : pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: { key: editKey, timestamp: nowMs },
        project: {
          ...state.project,
          updatedAt: now,
          relations: {
            ...state.project.relations,
            [relationId]: nextRelation
          }
        }
      }
    })
  },

  deleteViewEdges: (viewEdgeIds) => {
    const idSet = new Set(viewEdgeIds)
    const state = get()
    const canvas = state.project.canvases[state.activeCanvasId]
    if (!canvas || idSet.size === 0) return 0

    const removing = canvas.edges.filter((edge) => idSet.has(edge.id))
    if (removing.length === 0) return 0

    const nextEdges = canvas.edges.filter((edge) => !idSet.has(edge.id))
    const nextCanvases = {
      ...state.project.canvases,
      [canvas.id]: { ...canvas, edges: nextEdges }
    }

    const usedRelationIds = new Set<string>()
    for (const c of Object.values(nextCanvases)) {
      for (const e of c.edges) {
        usedRelationIds.add(e.relationId)
      }
    }

    const nextRelations = { ...state.project.relations }
    for (const edge of removing) {
      if (!usedRelationIds.has(edge.relationId)) {
        delete nextRelations[edge.relationId]
      }
    }

    set({
      past: pushPast(state.past, state.project),
      future: [],
      isDirty: true,
      lastEditMeta: null,
      project: {
        ...state.project,
        updatedAt: new Date().toISOString(),
        relations: nextRelations,
        canvases: nextCanvases
      }
    })

    return removing.length
  },

  deleteViewNodes: (viewNodeIds) => {
    const idSet = new Set(viewNodeIds)
    const state = get()
    const canvas = state.project.canvases[state.activeCanvasId]
    if (!canvas || idSet.size === 0) {
      return { removedCount: 0, deletedAssets: [], detachedAssets: [] }
    }

    const removingNodes = canvas.nodes.filter((node) => idSet.has(node.id))
    if (removingNodes.length === 0) {
      return { removedCount: 0, deletedAssets: [], detachedAssets: [] }
    }

    const removingPerAsset: Record<string, number> = {}
    for (const node of removingNodes) {
      removingPerAsset[node.assetId] = (removingPerAsset[node.assetId] ?? 0) + 1
    }

    const deletedAssetIds = Object.keys(removingPerAsset).filter(
      (id) => countAssetUsage(state.project, id) === removingPerAsset[id]
    )
    state.purgeAssets(deletedAssetIds, viewNodeIds)

    const deletedAssets: Array<{ id: string; name: string }> = []
    const detachedAssets: Array<{ id: string; name: string }> = []
    const remainingAssets = get().project.assets
    for (const id of Object.keys(removingPerAsset)) {
      const outcome = remainingAssets[id] ? detachedAssets : deletedAssets
      outcome.push({ id, name: state.project.assets[id].name })
    }
    return { removedCount: removingNodes.length, deletedAssets, detachedAssets }
  },

  purgeAssets: (assetIds, viewNodeIds = []) => {
    const assetSet = new Set(assetIds)
    const viewNodeSet = new Set(viewNodeIds)
    if (assetSet.size === 0 && viewNodeSet.size === 0) return

    set((state) => {
      const now = new Date().toISOString()
      const nextAssets = { ...state.project.assets }
      const removedEdgeRelations = new Set<string>()
      const nextCanvases = { ...state.project.canvases }
      for (const [canvasId, canvas] of Object.entries(state.project.canvases)) {
        const removedNodeIds = new Set(
          canvas.nodes
            .filter(
              (node) =>
                assetSet.has(node.assetId) ||
                (canvasId === state.activeCanvasId && viewNodeSet.has(node.id))
            )
            .map((node) => node.id)
        )
        if (removedNodeIds.size === 0) continue

        const nodeMap = new Map(canvas.nodes.map((node) => [node.id, node]))
        const nodes = canvas.nodes
          .filter((node) => !removedNodeIds.has(node.id))
          .map((node) => {
            if (node.parentViewNodeId && removedNodeIds.has(node.parentViewNodeId)) {
              const abs = getNodeAbsolutePosition(node.id, nodeMap)
              const asset = nextAssets[node.assetId]
              if (asset.deployedOnAssetId === nodeMap.get(node.parentViewNodeId)!.assetId) {
                nextAssets[node.assetId] = {
                  ...asset,
                  deployedOnAssetId: undefined,
                  updatedAt: now
                }
              }
              return {
                ...node,
                parentViewNodeId: undefined,
                position: { x: Math.round(abs.x), y: Math.round(abs.y) }
              }
            }
            return node
          })
        const edges = canvas.edges.filter((edge) => {
          if (
            removedNodeIds.has(edge.sourceViewNodeId) ||
            removedNodeIds.has(edge.targetViewNodeId)
          ) {
            removedEdgeRelations.add(edge.relationId)
            return false
          }
          return true
        })
        nextCanvases[canvasId] = { ...canvas, nodes, edges }
      }

      const [previouslyReachable, stillReachable] = [state.project.canvases, nextCanvases].map(
        (canvases) => {
          const reachable = new Set([state.project.rootCanvasId])
          for (const id of reachable) {
            for (const node of canvases[id].nodes) {
              const childId = nextAssets[node.assetId].childCanvasId
              if (childId && canvases[childId]) reachable.add(childId)
            }
          }
          return reachable
        }
      )
      const removedCanvasAssets = new Set<string>()
      for (const id of previouslyReachable) {
        if (stillReachable.has(id)) continue
        for (const node of nextCanvases[id].nodes) removedCanvasAssets.add(node.assetId)
        for (const edge of nextCanvases[id].edges) removedEdgeRelations.add(edge.relationId)
        delete nextCanvases[id]
      }

      const retainedAssets = new Set<string>()
      const retainedRelations = new Set<string>()
      for (const canvas of Object.values(nextCanvases)) {
        for (const node of canvas.nodes) retainedAssets.add(node.assetId)
        for (const edge of canvas.edges) retainedRelations.add(edge.relationId)
      }
      for (const id of removedCanvasAssets) {
        if (!retainedAssets.has(id)) assetSet.add(id)
      }
      for (const id of assetSet) delete nextAssets[id]
      for (const [id, asset] of Object.entries(nextAssets)) {
        if (asset.deployedOnAssetId && assetSet.has(asset.deployedOnAssetId)) {
          nextAssets[id] = { ...asset, deployedOnAssetId: undefined, updatedAt: now }
        }
      }

      const nextRelations = { ...state.project.relations }
      for (const [id, relation] of Object.entries(nextRelations)) {
        if (
          assetSet.has(relation.sourceAssetId) ||
          assetSet.has(relation.targetAssetId) ||
          (removedEdgeRelations.has(id) && !retainedRelations.has(id))
        ) {
          delete nextRelations[id]
        }
      }
      for (const [id, canvas] of Object.entries(nextCanvases)) {
        const edges = canvas.edges.filter(
          (edge) => !state.project.relations[edge.relationId] || nextRelations[edge.relationId]
        )
        if (edges.length !== canvas.edges.length) nextCanvases[id] = { ...canvas, edges }
      }

      const overview = state.project.executiveOverview
      const executiveOverview =
        overview && assetSet.size > 0
          ? {
              ...overview,
              slaMetrics: overview.slaMetrics.map((metric) =>
                metric.linkedAssetIds?.some((id) => assetSet.has(id))
                  ? {
                      ...metric,
                      linkedAssetIds: metric.linkedAssetIds.filter((id) => !assetSet.has(id))
                    }
                  : metric
              )
            }
          : overview

      return {
        activeCanvasId: nextCanvases[state.activeCanvasId]
          ? state.activeCanvasId
          : state.project.rootCanvasId,
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          assets: nextAssets,
          relations: nextRelations,
          canvases: nextCanvases,
          executiveOverview
        }
      }
    })
  },

  addBookmark: (bookmark) => {
    const now = new Date().toISOString()
    set((state) => ({
      past: pushPast(state.past, state.project),
      future: [],
      isDirty: true,
      lastEditMeta: null,
      project: {
        ...state.project,
        updatedAt: now,
        bookmarks: [...state.project.bookmarks, bookmark]
      }
    }))
  },

  updateBookmark: (id, patch) => {
    const now = new Date().toISOString()
    set((state) => {
      if (!state.project.bookmarks.some((b) => b.id === id)) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          bookmarks: state.project.bookmarks.map((item) =>
            item.id === id ? { ...item, ...patch } : item
          )
        }
      }
    })
  },

  deleteBookmark: (id) => {
    const now = new Date().toISOString()
    set((state) => {
      const next = state.project.bookmarks.filter((item) => item.id !== id)
      if (next.length === state.project.bookmarks.length) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          bookmarks: next
        }
      }
    })
  },

  reorderBookmarks: (ids) => {
    const now = new Date().toISOString()
    set((state) => {
      const map = new Map(state.project.bookmarks.map((item) => [item.id, item]))
      const reordered: CameraBookmark[] = []
      for (const id of ids) {
        const found = map.get(id)
        if (found) {
          reordered.push(found)
          map.delete(id)
        }
      }
      for (const rest of map.values()) {
        reordered.push(rest)
      }
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          bookmarks: reordered
        }
      }
    })
  },

  addAnnotation: (kind, position) => {
    const id = nanoid()
    const now = new Date().toISOString()
    const annotation: CanvasAnnotation =
      kind === 'zone'
        ? {
            id,
            kind: 'zone',
            title: '逻辑分区 / 安全域',
            content: '',
            position: { x: Math.round(position.x), y: Math.round(position.y) },
            size: { width: 460, height: 300 },
            color: '#2563eb',
            groupsNodes: true
          }
        : {
            id,
            kind: 'note',
            title: '架构便签',
            content: '点击编辑架构注释...',
            position: { x: Math.round(position.x), y: Math.round(position.y) },
            size: { width: 220, height: 130 },
            color: '#d97706'
          }

    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      if (!canvas) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          canvases: {
            ...state.project.canvases,
            [canvas.id]: {
              ...canvas,
              annotations: [...(canvas.annotations ?? []), annotation]
            }
          }
        }
      }
    })
    return id
  },

  updateAnnotation: (annotationId, patch, options) => {
    const now = new Date().toISOString()
    const nowMs = Date.now()
    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      const list = canvas?.annotations ?? []
      if (!canvas || !list.some((item) => item.id === annotationId)) return state
      const editKey = `annotation:${annotationId}`
      const shouldCoalesce =
        options?.recordHistory === false ||
        (state.lastEditMeta?.key === editKey &&
          nowMs - state.lastEditMeta.timestamp < EDIT_COALESCE_MS)
      const nextAnnotations = list.map((item) =>
        item.id === annotationId ? { ...item, ...patch } : item
      )
      return {
        past: shouldCoalesce ? state.past : pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: { key: editKey, timestamp: nowMs },
        project: {
          ...state.project,
          updatedAt: now,
          canvases: {
            ...state.project.canvases,
            [canvas.id]: { ...canvas, annotations: nextAnnotations }
          }
        }
      }
    })
  },

  deleteAnnotation: (annotationId) => {
    const now = new Date().toISOString()
    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      const list = canvas?.annotations ?? []
      const next = list.filter((item) => item.id !== annotationId)
      if (!canvas || next.length === list.length) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          canvases: {
            ...state.project.canvases,
            [canvas.id]: {
              ...canvas,
              annotations: next,
              nodes: canvas.nodes.map((node) =>
                node.zoneAnnotationId === annotationId
                  ? { ...node, zoneAnnotationId: undefined }
                  : node
              )
            }
          }
        }
      }
    })
  },

  savePerspective: (perspective) => {
    const now = new Date().toISOString()
    set((state) => {
      const current = state.project.perspectives ?? []
      const exists = current.some((item) => item.id === perspective.id)
      const next = exists
        ? current.map((item) => (item.id === perspective.id ? perspective : item))
        : [perspective, ...current]
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          perspectives: next
        }
      }
    })
  },

  deletePerspective: (id) => {
    const now = new Date().toISOString()
    set((state) => {
      const current = state.project.perspectives ?? []
      const next = current.filter((item) => item.id !== id)
      if (next.length === current.length) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          perspectives: next
        }
      }
    })
  },

  applyGeneratedTopology: (payload) => {
    const now = new Date().toISOString()
    set((state) => {
      const canvas = state.project.canvases[state.activeCanvasId]
      if (!canvas) return state

      const addedAssets: Record<string, AssetEntity> = {}
      const assetIdToViewId = new Map<string, string>()
      const addedNodes: ViewNode[] = []

      for (let i = 0; i < payload.assets.length; i += 1) {
        const asset = payload.assets[i]
        addedAssets[asset.id] = asset
        const viewNodeId = nanoid()
        assetIdToViewId.set(asset.id, viewNodeId)
        addedNodes.push({
          id: viewNodeId,
          assetId: asset.id,
          position: {
            x: 80 + (i % 4) * 280,
            y: 80 + Math.floor(i / 4) * 180
          },
          size: asset.isContainer ? { ...DEFAULT_CONTAINER_SIZE } : undefined
        })
      }

      const addedRelations: Record<string, RelationEntity> = {}
      const addedEdges: ViewEdge[] = []
      for (const rel of payload.relations) {
        const srcViewId = assetIdToViewId.get(rel.sourceAssetId)
        const dstViewId = assetIdToViewId.get(rel.targetAssetId)
        if (!srcViewId || !dstViewId) continue
        addedRelations[rel.id] = rel
        addedEdges.push({
          id: nanoid(),
          relationId: rel.id,
          sourceViewNodeId: srcViewId,
          targetViewNodeId: dstViewId
        })
      }

      const isReplace = payload.mode === 'replace'
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          assets: isReplace ? addedAssets : { ...state.project.assets, ...addedAssets },
          relations: isReplace ? addedRelations : { ...state.project.relations, ...addedRelations },
          executiveOverview:
            payload.executiveOverview ?? (isReplace ? undefined : state.project.executiveOverview),
          drills: isReplace
            ? payload.drills
            : payload.drills?.length
              ? [...(state.project.drills ?? []), ...payload.drills]
              : state.project.drills,
          canvases: {
            ...state.project.canvases,
            [canvas.id]: {
              ...canvas,
              nodes: isReplace ? addedNodes : [...canvas.nodes, ...addedNodes],
              edges: isReplace ? addedEdges : [...canvas.edges, ...addedEdges],
              annotations: isReplace
                ? (payload.annotations ?? [])
                : [...(canvas.annotations ?? []), ...(payload.annotations ?? [])]
            }
          }
        }
      }
    })
  },

  updateResilienceConfig: (patch) => {
    const now = new Date().toISOString()
    const key = `resilience:${Object.keys(patch).join(',')}`
    const timestamp = Date.now()
    set((state) => {
      const coalesce =
        state.lastEditMeta?.key === key &&
        timestamp - state.lastEditMeta.timestamp < EDIT_COALESCE_MS
      return {
        past: coalesce ? state.past : pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: { key, timestamp },
        project: { ...state.project, ...patch, updatedAt: now }
      }
    })
  },

  addScript: (script, generated) => {
    const now = new Date().toISOString()
    set((state) => {
      const assets = { ...state.project.assets }
      const relations = { ...state.project.relations }
      for (const { id, businessRole, resiliencePromise, tier } of generated?.assetUpdates ?? []) {
        const asset = assets[id]
        if (asset)
          assets[id] = {
            ...asset,
            businessRole: businessRole ?? asset.businessRole,
            resiliencePromise: resiliencePromise ?? asset.resiliencePromise,
            tier: tier ?? asset.tier,
            updatedAt: now
          }
      }
      for (const { id, flowKind, tier } of generated?.relationUpdates ?? []) {
        const relation = relations[id]
        if (relation)
          relations[id] = {
            ...relation,
            flowKind: flowKind ?? relation.flowKind,
            tier: tier ?? relation.tier
          }
      }
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          scripts: [script, ...state.project.scripts],
          assets,
          relations,
          executiveOverview: generated?.executiveOverview ?? state.project.executiveOverview,
          drills: generated?.drills?.length
            ? [...(state.project.drills ?? []), ...generated.drills]
            : state.project.drills
        }
      }
    })
  },

  createManualScript: (name) => {
    const now = new Date().toISOString()
    const existingCount = get().project.scripts.length
    const script: PresentationScript = {
      id: nanoid(),
      name: name?.trim() || `手动演播剧本 ${existingCount + 1}`,
      steps: [],
      createdAt: now,
      updatedAt: now
    }
    set((state) => ({
      past: pushPast(state.past, state.project),
      future: [],
      isDirty: true,
      lastEditMeta: null,
      project: {
        ...state.project,
        updatedAt: now,
        scripts: [script, ...state.project.scripts]
      }
    }))
    return script
  },

  appendDirectorStep: (scriptId, stepInput) => {
    const target = get().project.scripts.find((s) => s.id === scriptId)
    if (!target) return null
    const now = new Date().toISOString()
    const created: DirectorStep = {
      ...stepInput,
      id: nanoid(),
      order: target.steps.length + 1
    }
    set((state) => ({
      past: pushPast(state.past, state.project),
      future: [],
      isDirty: true,
      lastEditMeta: null,
      project: {
        ...state.project,
        updatedAt: now,
        scripts: state.project.scripts.map((s) =>
          s.id === scriptId ? { ...s, updatedAt: now, steps: [...s.steps, created] } : s
        )
      }
    }))
    return created
  },

  convertBookmarksToScript: (name) => {
    const bookmarks = get().project.bookmarks
    if (bookmarks.length === 0) return null
    const now = new Date().toISOString()
    const script: PresentationScript = {
      id: nanoid(),
      name: name?.trim() || '书签升格分镜剧本',
      steps: bookmarks.map((bm, idx) => ({
        id: nanoid(),
        order: idx + 1,
        title: bm.title,
        canvasId: bm.canvasId,
        renderMode: bm.renderMode,
        durationSec: 5,
        viewport2d: bm.viewport2d,
        camera3d: bm.camera3d,
        focusedAssetId: bm.focusedAssetId,
        traceHighlightAssetId: bm.traceHighlightAssetId,
        narration: `${bm.title}：展示核心架构视角的节点分布与关键依赖关系。`
      })),
      createdAt: now,
      updatedAt: now
    }
    set((state) => ({
      past: pushPast(state.past, state.project),
      future: [],
      isDirty: true,
      lastEditMeta: null,
      project: {
        ...state.project,
        updatedAt: now,
        scripts: [script, ...state.project.scripts]
      }
    }))
    return script
  },

  updateScript: (scriptId, patch) => {
    const now = new Date().toISOString()
    set((state) => {
      if (!state.project.scripts.some((s) => s.id === scriptId)) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          scripts: state.project.scripts.map((s) =>
            s.id === scriptId ? { ...s, ...patch, updatedAt: now } : s
          )
        }
      }
    })
  },

  deleteScript: (scriptId) => {
    const now = new Date().toISOString()
    set((state) => {
      const next = state.project.scripts.filter((s) => s.id !== scriptId)
      if (next.length === state.project.scripts.length) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          scripts: next
        }
      }
    })
  },

  updateDirectorStep: (scriptId, stepId, patch) => {
    const now = new Date().toISOString()
    set((state) => {
      if (!state.project.scripts.some((s) => s.id === scriptId)) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          scripts: state.project.scripts.map((s) =>
            s.id === scriptId
              ? {
                  ...s,
                  updatedAt: now,
                  steps: s.steps.map((step) => (step.id === stepId ? { ...step, ...patch } : step))
                }
              : s
          )
        }
      }
    })
  },

  deleteDirectorStep: (scriptId, stepId) => {
    const now = new Date().toISOString()
    set((state) => {
      if (!state.project.scripts.some((s) => s.id === scriptId)) return state
      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          scripts: state.project.scripts.map((s) => {
            if (s.id !== scriptId) return s
            const filtered = s.steps
              .filter((step) => step.id !== stepId)
              .map((step, idx) => ({ ...step, order: idx + 1 }))
            return { ...s, updatedAt: now, steps: filtered }
          })
        }
      }
    })
  },

  reorderDirectorSteps: (scriptId, stepIds) => {
    const now = new Date().toISOString()
    set((state) => {
      const targetScript = state.project.scripts.find((s) => s.id === scriptId)
      if (!targetScript) return state
      const stepMap = new Map(targetScript.steps.map((step) => [step.id, step]))
      const reordered: DirectorStep[] = []
      for (const id of stepIds) {
        const found = stepMap.get(id)
        if (found) {
          reordered.push(found)
          stepMap.delete(id)
        }
      }
      for (const rest of stepMap.values()) {
        reordered.push(rest)
      }
      const normalized = reordered.map((step, idx) => ({ ...step, order: idx + 1 }))

      return {
        past: pushPast(state.past, state.project),
        future: [],
        isDirty: true,
        lastEditMeta: null,
        project: {
          ...state.project,
          updatedAt: now,
          scripts: state.project.scripts.map((s) =>
            s.id === scriptId ? { ...s, updatedAt: now, steps: normalized } : s
          )
        }
      }
    })
  },

  undo: () => {
    set((state) => {
      if (state.past.length === 0) return state
      const previous = state.past[state.past.length - 1]
      const nextPast = state.past.slice(0, -1)
      const activeCanvasId = previous.canvases[state.activeCanvasId]
        ? state.activeCanvasId
        : previous.rootCanvasId
      return {
        project: previous,
        activeCanvasId,
        past: nextPast,
        future: [state.project, ...state.future].slice(0, MAX_HISTORY),
        isDirty: true,
        lastEditMeta: null
      }
    })
  },

  redo: () => {
    set((state) => {
      if (state.future.length === 0) return state
      const next = state.future[0]
      const nextFuture = state.future.slice(1)
      const activeCanvasId = next.canvases[state.activeCanvasId]
        ? state.activeCanvasId
        : next.rootCanvasId
      return {
        project: next,
        activeCanvasId,
        past: pushPast(state.past, state.project),
        future: nextFuture,
        isDirty: true,
        lastEditMeta: null
      }
    })
  }
}))
