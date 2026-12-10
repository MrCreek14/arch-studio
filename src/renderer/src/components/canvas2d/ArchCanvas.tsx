import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  useStoreApi,
  type Connection,
  type NodeChange,
  type OnConnectStartParams,
  type OnNodeDrag
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  BoxSelect,
  FilterX,
  GitBranch,
  Hand,
  Plus,
  Shield,
  StickyNote,
  Trash2,
  X
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ArchLayer } from '../../../../shared/schema'
import { ARCH_LAYERS, ARCH_LAYER_META, DND_ASSET_ID, DND_TEMPLATE_ID } from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useTemplateStore } from '../../store/templateStore'
import { useUiStore } from '../../store/uiStore'
import {
  computeAlignUpdates,
  computeDistributeUpdates,
  computeSnapGuides
} from '../../utils/canvasAlignment'
import {
  getNodeAbsolutePosition,
  getNodeDepth,
  getNodeSize,
  sortViewNodesParentsFirst
} from '../../utils/canvasGeometry'
import {
  ArchNoteNode,
  ArchZoneNode,
  type ArchNoteFlowNode,
  type ArchZoneFlowNode
} from './ArchAnnotationNode'
import { ArchAssetNode, type ArchFlowNode } from './ArchAssetNode'
import { ArchContainerNode, type ArchContainerFlowNode } from './ArchContainerNode'
import { ArchRelationEdge, type ArchFlowEdge } from './ArchRelationEdge'
import { EdgePresetPopover } from './EdgePresetPopover'

type AnyFlowNode = ArchFlowNode | ArchContainerFlowNode | ArchZoneFlowNode | ArchNoteFlowNode

function isAssetFlowNode(node: AnyFlowNode): node is ArchFlowNode | ArchContainerFlowNode {
  return node.type === 'archAsset' || node.type === 'archContainer'
}

const nodeTypes = {
  archAsset: ArchAssetNode,
  archContainer: ArchContainerNode,
  archZone: ArchZoneNode,
  archNote: ArchNoteNode
}

const edgeTypes = {
  archRelation: ArchRelationEdge
}

interface ContextMenuState {
  canvasId: string
  x: number
  y: number
  clientX: number
  clientY: number
  viewNodeId?: string
  assetId?: string
}

interface PendingEdgePopover {
  canvasId: string
  relationId: string
  viewEdgeId: string
  x: number
  y: number
}

interface PendingConnectCreate {
  canvasId: string
  sourceViewNodeId: string
  sourceHandle?: string
  x: number
  y: number
  flowPos: { x: number; y: number }
}

interface SnapScreenGuides {
  vertical: number[]
  horizontal: number[]
}

export function ArchCanvas(): React.JSX.Element {
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const flowStore = useStoreApi<AnyFlowNode, ArchFlowEdge>()
  const {
    screenToFlowPosition,
    flowToScreenPosition,
    fitView,
    setCenter,
    getViewport,
    setViewport,
    getNodes,
    getEdges
  } = useReactFlow<AnyFlowNode, ArchFlowEdge>()

  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const activeCanvas = useProjectStore((state) => state.project.canvases[state.activeCanvasId])
  const assets = useProjectStore((state) => state.project.assets)
  const relations = useProjectStore((state) => state.project.relations)

  const createAssetFromTemplateAndDrop = useProjectStore(
    (state) => state.createAssetFromTemplateAndDrop
  )
  const createBlankAssetAndDrop = useProjectStore((state) => state.createBlankAssetAndDrop)
  const createAssetByLayerAndDrop = useProjectStore((state) => state.createAssetByLayerAndDrop)
  const duplicateAssetsAndDrop = useProjectStore((state) => state.duplicateAssetsAndDrop)
  const dropExistingAsset = useProjectStore((state) => state.dropExistingAsset)
  const ensureChildCanvas = useProjectStore((state) => state.ensureChildCanvas)
  const beginNodeDrag = useProjectStore((state) => state.beginNodeDrag)
  const moveViewNodes = useProjectStore((state) => state.moveViewNodes)
  const batchMoveViewNodes = useProjectStore((state) => state.batchMoveViewNodes)
  const batchUpdateAssetLayer = useProjectStore((state) => state.batchUpdateAssetLayer)
  const finalizeNodeDrag = useProjectStore((state) => state.finalizeNodeDrag)
  const endNodeDrag = useProjectStore((state) => state.endNodeDrag)
  const setCanvasViewport = useProjectStore((state) => state.setCanvasViewport)
  const addAnnotation = useProjectStore((state) => state.addAnnotation)
  const updateAnnotation = useProjectStore((state) => state.updateAnnotation)
  const deleteAnnotation = useProjectStore((state) => state.deleteAnnotation)
  const connectViewNodes = useProjectStore((state) => state.connectViewNodes)
  const reconnectViewEdge = useProjectStore((state) => state.reconnectViewEdge)
  const applyEdgeTemplate = useProjectStore((state) => state.applyEdgeTemplate)
  const deleteViewNodes = useProjectStore((state) => state.deleteViewNodes)
  const deleteViewEdges = useProjectStore((state) => state.deleteViewEdges)
  const purgeAssets = useProjectStore((state) => state.purgeAssets)
  const undo = useProjectStore((state) => state.undo)

  const templateResources = useTemplateStore((state) => state.resources)

  const selectedViewNodeId = useUiStore((state) => state.selectedViewNodeId)
  const selectedViewNodeIds = useUiStore((state) => state.selectedViewNodeIds)
  const selectedViewEdgeId = useUiStore((state) => state.selectedViewEdgeId)
  const traceAnchorAssetId = useUiStore((state) => state.traceAnchorAssetId)
  const focusRequest = useUiStore((state) => state.focusRequest)
  const canvasInteractionMode = useUiStore((state) => state.canvasInteractionMode)
  const setCanvasInteractionMode = useUiStore((state) => state.setCanvasInteractionMode)
  const copiedViewNodes = useUiStore((state) => state.copiedViewNodes)
  const setCopiedViewNodes = useUiStore((state) => state.setCopiedViewNodes)
  const activeLayerFilter = useUiStore((state) => state.activeLayerFilter)
  const activeRelationFilter = useUiStore((state) => state.activeRelationFilter)
  const clearPerspectiveFilter = useUiStore((state) => state.clearPerspectiveFilter)
  const selectNode = useUiStore((state) => state.selectNode)
  const setSelectedViewNodeIds = useUiStore((state) => state.setSelectedViewNodeIds)
  const selectEdge = useUiStore((state) => state.selectEdge)
  const clearSelection = useUiStore((state) => state.clearSelection)
  const enterSubCanvas = useUiStore((state) => state.enterSubCanvas)
  const toggleTrace = useUiStore((state) => state.toggleTrace)
  const clearTrace = useUiStore((state) => state.clearTrace)
  const triggerFlashNode = useUiStore((state) => state.triggerFlashNode)
  const showToast = useUiStore((state) => state.showToast)

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [selectedAnnotationIds, setSelectedAnnotationIds] = useState<Set<string>>(() => new Set())
  const [edgePopover, setEdgePopover] = useState<PendingEdgePopover | null>(null)
  const [connectCreate, setConnectCreate] = useState<PendingConnectCreate | null>(null)
  const [connectCreateName, setConnectCreateName] = useState('')
  const [nodeMeasurements, setNodeMeasurements] = useState<Record<string, AnyFlowNode['measured']>>(
    {}
  )
  const [snapGuides, setSnapGuides] = useState<SnapScreenGuides>({ vertical: [], horizontal: [] })
  const pendingConnectRef = useRef<OnConnectStartParams | null>(null)
  const connectSuccessRef = useRef(false)
  const reconnectingRef = useRef(false)
  const lastHandledFocusNonceRef = useRef<number>(0)
  const skipNextViewportRestoreRef = useRef<boolean>(false)

  const visibleLayerSet = useMemo(
    () => (activeLayerFilter ? new Set(activeLayerFilter) : null),
    [activeLayerFilter]
  )
  const visibleRelationSet = useMemo(
    () => (activeRelationFilter ? new Set(activeRelationFilter) : null),
    [activeRelationFilter]
  )

  const orderedViewNodes = useMemo(() => {
    if (!activeCanvas) return []
    return sortViewNodesParentsFirst(activeCanvas.nodes, assets)
  }, [activeCanvas, assets])

  const visibleNodeIdSet = useMemo(() => {
    const set = new Set<string>()
    for (const viewNode of orderedViewNodes) {
      const asset = assets[viewNode.assetId]
      if (!asset) continue
      if (!visibleLayerSet || visibleLayerSet.has(asset.layer)) {
        set.add(viewNode.id)
      }
    }
    return set
  }, [orderedViewNodes, assets, visibleLayerSet])

  const nodes = useMemo<AnyFlowNode[]>(() => {
    const nodeMap = new Map(orderedViewNodes.map((item) => [item.id, item]))
    const selectedSet = new Set(selectedViewNodeIds)
    if (selectedViewNodeId) selectedSet.add(selectedViewNodeId)

    const assetNodes: AnyFlowNode[] = orderedViewNodes
      .filter((viewNode) => visibleNodeIdSet.has(viewNode.id))
      .map((viewNode) => {
        const asset = assets[viewNode.assetId]
        const isContainer = Boolean(asset?.isContainer)
        const depth = getNodeDepth(viewNode.id, nodeMap)
        const size = getNodeSize(viewNode, asset)
        const validParentId =
          viewNode.parentViewNodeId && visibleNodeIdSet.has(viewNode.parentViewNodeId)
            ? viewNode.parentViewNodeId
            : undefined
        const pos =
          viewNode.parentViewNodeId && !validParentId
            ? getNodeAbsolutePosition(viewNode.id, nodeMap)
            : viewNode.position

        if (isContainer) {
          return {
            id: viewNode.id,
            type: 'archContainer',
            position: pos,
            parentId: validParentId,
            style: { width: size.width, height: size.height },
            measured: nodeMeasurements[viewNode.id],
            zIndex: depth * 2,
            data: { assetId: viewNode.assetId },
            selected: selectedSet.has(viewNode.id)
          }
        }

        return {
          id: viewNode.id,
          type: 'archAsset',
          position: pos,
          parentId: validParentId,
          measured: nodeMeasurements[viewNode.id],
          zIndex: 10 + depth * 2,
          data: { assetId: viewNode.assetId },
          selected: selectedSet.has(viewNode.id)
        }
      })

    const annotationNodes: AnyFlowNode[] = (activeCanvas?.annotations ?? []).map((ann) => ({
      id: `ann-${ann.id}`,
      type: ann.kind === 'zone' ? 'archZone' : 'archNote',
      position: ann.position,
      style: {
        width: ann.size.width,
        height: ann.size.height,
        // Keep selected zones behind their member nodes.
        zIndex: ann.kind === 'zone' ? -10 : undefined
      },
      measured: nodeMeasurements[`ann-${ann.id}`],
      zIndex: ann.kind === 'zone' ? -10 : 40,
      selected: selectedAnnotationIds.has(`ann-${ann.id}`),
      data: { annotationId: ann.id }
    }))

    return [
      ...annotationNodes.filter((n) => n.type === 'archZone'),
      ...assetNodes,
      ...annotationNodes.filter((n) => n.type === 'archNote')
    ]
  }, [
    activeCanvas?.annotations,
    nodeMeasurements,
    orderedViewNodes,
    assets,
    selectedAnnotationIds,
    selectedViewNodeId,
    selectedViewNodeIds,
    visibleNodeIdSet
  ])

  const edges = useMemo<ArchFlowEdge[]>(() => {
    if (!activeCanvas) return []
    return activeCanvas.edges
      .filter((viewEdge) => {
        const relation = relations[viewEdge.relationId]
        if (!relation) return false
        if (
          !visibleNodeIdSet.has(viewEdge.sourceViewNodeId) ||
          !visibleNodeIdSet.has(viewEdge.targetViewNodeId)
        ) {
          return false
        }
        if (visibleRelationSet && !visibleRelationSet.has(relation.category)) return false
        return true
      })
      .map((viewEdge) => ({
        id: viewEdge.id,
        type: 'archRelation',
        source: viewEdge.sourceViewNodeId,
        target: viewEdge.targetViewNodeId,
        sourceHandle: viewEdge.sourceHandle ?? 'bottom',
        targetHandle: viewEdge.targetHandle ?? 'top',
        data: { relationId: viewEdge.relationId },
        selected: viewEdge.id === selectedViewEdgeId,
        reconnectable: viewEdge.id === selectedViewEdgeId
      }))
  }, [activeCanvas, relations, selectedViewEdgeId, visibleNodeIdSet, visibleRelationSet])

  // 切换画布时恢复之前保存的 viewport（若正等待跨画布聚焦则让位于 setCenter）
  useEffect(() => {
    if (!activeCanvas) return
    if (
      (focusRequest && focusRequest.nonce !== lastHandledFocusNonceRef.current) ||
      skipNextViewportRestoreRef.current
    ) {
      skipNextViewportRestoreRef.current = false
      return
    }
    const targetViewport = activeCanvas.viewport ?? { x: 40, y: 40, zoom: 1 }
    void setViewport(targetViewport, { duration: 0 })
  }, [activeCanvasId, activeCanvas?.viewport]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleDeleteNodes = useCallback(
    (viewNodeIds: string[]) => {
      if (viewNodeIds.length === 0) return
      const outcome = deleteViewNodes(viewNodeIds)
      if (outcome.removedCount === 0) return
      const past = useProjectStore.getState().past
      const undoAction = {
        label: '撤销',
        onClick: () => {
          if (useProjectStore.getState().past === past) undo()
        }
      }

      if (selectedViewNodeId && viewNodeIds.includes(selectedViewNodeId)) {
        clearSelection()
      }

      if (outcome.detachedAssets.length > 0) {
        const names = outcome.detachedAssets.map((item) => item.name).join('、')
        const idsToPurge = outcome.detachedAssets.map((item) => item.id)
        showToast(`已从当前画布移出「${names}」（仍在其他视图中使用）`, {
          actions: [
            undoAction,
            {
              label: '从整个方案彻底删除',
              variant: 'danger',
              onClick: () => {
                const canvasId = useProjectStore.getState().activeCanvasId
                purgeAssets(idsToPurge)
                const { activeCanvasId } = useProjectStore.getState()
                if (canvasId !== activeCanvasId)
                  useUiStore.getState().resetNavigation(activeCanvasId)
              }
            }
          ]
        })
      } else {
        showToast('已删除', {
          actions: [undoAction]
        })
      }
    },
    [clearSelection, deleteViewNodes, purgeAssets, selectedViewNodeId, showToast, undo]
  )

  const handleDeleteEdges = useCallback(
    (viewEdgeIds: string[]) => {
      if (viewEdgeIds.length === 0) return
      const count = deleteViewEdges(viewEdgeIds)
      if (count === 0) return
      if (selectedViewEdgeId && viewEdgeIds.includes(selectedViewEdgeId)) {
        clearSelection()
      }
      setEdgePopover(null)
      const past = useProjectStore.getState().past
      showToast('已删除连线', {
        actions: [
          {
            label: '撤销',
            onClick: () => {
              if (useProjectStore.getState().past === past) undo()
            }
          }
        ]
      })
    },
    [clearSelection, deleteViewEdges, selectedViewEdgeId, showToast, undo]
  )

  useEffect(() => {
    if (!focusRequest || !activeCanvas || focusRequest.nonce === lastHandledFocusNonceRef.current) {
      return
    }

    if (focusRequest.viewEdgeId && focusRequest.relationId) {
      const edge = activeCanvas.edges.find((item) => item.id === focusRequest.viewEdgeId)
      if (!edge) return
      lastHandledFocusNonceRef.current = focusRequest.nonce
      skipNextViewportRestoreRef.current = true
      selectEdge(edge.id, edge.relationId)
      const nodeMap = new Map(activeCanvas.nodes.map((node) => [node.id, node]))
      const src = nodeMap.get(edge.sourceViewNodeId)
      const dst = nodeMap.get(edge.targetViewNodeId)
      if (src && dst) {
        const srcAbs = getNodeAbsolutePosition(src.id, nodeMap)
        const dstAbs = getNodeAbsolutePosition(dst.id, nodeMap)
        window.requestAnimationFrame(() => {
          void setCenter((srcAbs.x + dstAbs.x) / 2 + 116, (srcAbs.y + dstAbs.y) / 2 + 44, {
            zoom: 1,
            duration: 240
          })
        })
      }
      return
    }

    const targetNode =
      (focusRequest.viewNodeId
        ? activeCanvas.nodes.find((item) => item.id === focusRequest.viewNodeId)
        : undefined) ??
      (focusRequest.assetId
        ? activeCanvas.nodes.find((item) => item.assetId === focusRequest.assetId)
        : undefined)

    if (!targetNode) return
    lastHandledFocusNonceRef.current = focusRequest.nonce
    skipNextViewportRestoreRef.current = true
    const nodeMap = new Map(activeCanvas.nodes.map((node) => [node.id, node]))
    const abs = getNodeAbsolutePosition(targetNode.id, nodeMap)
    const size = getNodeSize(targetNode, assets[targetNode.assetId])

    selectNode(targetNode.id, targetNode.assetId)
    triggerFlashNode(targetNode.id)
    window.requestAnimationFrame(() => {
      void setCenter(abs.x + size.width / 2, abs.y + size.height / 2, {
        zoom: 1,
        duration: 240
      })
    })
  }, [focusRequest, activeCanvas, assets, selectEdge, selectNode, setCenter, triggerFlashNode])

  useEffect(() => {
    const closeOverlays = (event: MouseEvent): void => {
      const target = event.target as HTMLElement | null
      if (target?.closest('[data-overlay-keep="true"]')) return
      setContextMenu(null)
      setEdgePopover(null)
      setConnectCreate(null)
    }
    window.addEventListener('mousedown', closeOverlays)
    return () => window.removeEventListener('mousedown', closeOverlays)
  }, [])

  const handleNodesChange = useCallback(
    (changes: NodeChange<AnyFlowNode>[]) => {
      const posUpdates: Array<{ id: string; position: { x: number; y: number } }> = []
      const annUpdates: Array<{ id: string; position: { x: number; y: number } }> = []
      const zoneUpdates: typeof annUpdates = []
      const annotationSelection: Array<{ id: string; selected: boolean }> = []
      let measurements: typeof nodeMeasurements | undefined
      let selection: Set<string> | undefined
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          if (change.id.startsWith('ann-')) {
            const id = change.id.slice(4)
            const isGroupMove =
              change.dragging !== undefined &&
              activeCanvas?.annotations?.some((item) => item.id === id && item.groupsNodes)
            const updates = isGroupMove ? zoneUpdates : annUpdates
            updates.push({ id, position: change.position })
          } else {
            posUpdates.push({ id: change.id, position: change.position })
          }
        } else if (change.type === 'dimensions' && change.dimensions) {
          measurements ??= {}
          measurements[change.id] = change.dimensions
        } else if (change.type === 'select') {
          if (change.id.startsWith('ann-')) {
            // A box selection inside a zone should select the assets in it.
            if (!change.selected || !flowStore.getState().userSelectionRect) {
              annotationSelection.push(change)
            }
          } else {
            selection ??= new Set(useUiStore.getState().selectedViewNodeIds)
            if (change.selected) selection.add(change.id)
            else selection.delete(change.id)
          }
        }
      }
      if (measurements) setNodeMeasurements((current) => ({ ...current, ...measurements }))
      if (annotationSelection.length > 0) {
        setSelectedAnnotationIds((current) => {
          const next = new Set(current)
          for (const change of annotationSelection) {
            if (change.selected) next.add(change.id)
            else next.delete(change.id)
          }
          return next
        })
      }
      if (selection) {
        const ids = [...selection]
        const assetId =
          ids.length === 1
            ? activeCanvas?.nodes.find((node) => node.id === ids[0])?.assetId
            : undefined
        setSelectedViewNodeIds(ids, assetId)
      }
      moveViewNodes(posUpdates, zoneUpdates)
      for (const ann of annUpdates) {
        updateAnnotation(
          ann.id,
          { position: { x: Math.round(ann.position.x), y: Math.round(ann.position.y) } },
          { recordHistory: false }
        )
      }
    },
    [activeCanvas, flowStore, moveViewNodes, setSelectedViewNodeIds, updateAnnotation]
  )

  useEffect(() => {
    const { selectedViewNodeIds, selectedViewEdgeId } = useUiStore.getState()
    const visibleIds = selectedViewNodeIds.filter((id) => visibleNodeIdSet.has(id))
    if (visibleIds.length !== selectedViewNodeIds.length) {
      const primary = orderedViewNodes.find((node) => node.id === visibleIds[0])
      setSelectedViewNodeIds(visibleIds, primary?.assetId)
    } else if (selectedViewEdgeId && !edges.some((edge) => edge.id === selectedViewEdgeId)) {
      clearSelection()
    }
  }, [clearSelection, edges, orderedViewNodes, setSelectedViewNodeIds, visibleNodeIdSet])

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return
      if (connection.source.startsWith('ann-') || connection.target.startsWith('ann-')) return
      connectSuccessRef.current = true
      const created = connectViewNodes({
        sourceViewNodeId: connection.source,
        targetViewNodeId: connection.target,
        sourceHandle: connection.sourceHandle ?? undefined,
        targetHandle: connection.targetHandle ?? undefined
      })
      if (!created) return

      selectEdge(created.viewEdgeId, created.relationId)
      showToast('已建立连线关系')

      const canvas = useProjectStore.getState().project.canvases[activeCanvasId]
      const rect = wrapperRef.current?.getBoundingClientRect()
      if (canvas && rect) {
        const nodeMap = new Map(canvas.nodes.map((item) => [item.id, item]))
        const srcNode = nodeMap.get(connection.source)
        const dstNode = nodeMap.get(connection.target)
        if (srcNode && dstNode) {
          const srcAbs = getNodeAbsolutePosition(srcNode.id, nodeMap)
          const dstAbs = getNodeAbsolutePosition(dstNode.id, nodeMap)
          const srcSize = getNodeSize(srcNode, assets[srcNode.assetId])
          const dstSize = getNodeSize(dstNode, assets[dstNode.assetId])
          const midFlow = {
            x: (srcAbs.x + srcSize.width / 2 + dstAbs.x + dstSize.width / 2) / 2,
            y: (srcAbs.y + srcSize.height / 2 + dstAbs.y + dstSize.height / 2) / 2
          }
          const screenPt = flowToScreenPosition(midFlow)
          setEdgePopover({
            canvasId: activeCanvasId,
            relationId: created.relationId,
            viewEdgeId: created.viewEdgeId,
            x: screenPt.x - rect.left,
            y: screenPt.y - rect.top
          })
        }
      }
    },
    [activeCanvasId, assets, connectViewNodes, flowToScreenPosition, selectEdge, showToast]
  )

  const handleConnectStart = useCallback(
    (_event: MouseEvent | TouchEvent, params: OnConnectStartParams) => {
      connectSuccessRef.current = false
      pendingConnectRef.current = params
    },
    []
  )

  const handleConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent) => {
      const startParams = pendingConnectRef.current
      pendingConnectRef.current = null
      if (
        reconnectingRef.current ||
        connectSuccessRef.current ||
        !startParams?.nodeId ||
        startParams.nodeId.startsWith('ann-')
      ) {
        return
      }
      const targetEl = event.target as HTMLElement | null
      if (!targetEl?.classList.contains('react-flow__pane')) return

      const clientX = 'changedTouches' in event ? event.changedTouches[0].clientX : event.clientX
      const clientY = 'changedTouches' in event ? event.changedTouches[0].clientY : event.clientY
      const rect = wrapperRef.current?.getBoundingClientRect()
      if (!rect) return

      setConnectCreateName('')
      setConnectCreate({
        canvasId: activeCanvasId,
        sourceViewNodeId: startParams.nodeId,
        sourceHandle: startParams.handleId ?? undefined,
        x: Math.min(Math.max(12, clientX - rect.left), Math.max(12, rect.width - 260)),
        y: Math.min(Math.max(12, clientY - rect.top), Math.max(12, rect.height - 230)),
        flowPos: screenToFlowPosition({ x: clientX, y: clientY })
      })
    },
    [activeCanvasId, screenToFlowPosition]
  )

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY })
      const templateId = event.dataTransfer.getData(DND_TEMPLATE_ID)
      if (templateId) {
        const template = templateResources.find((item) => item.id === templateId)
        if (!template) return
        const created = createAssetFromTemplateAndDrop(template, position)
        selectNode(created.viewNodeId, created.assetId)
        showToast(`已添加「${template.name}」到画布`)
        return
      }

      const existingAssetId = event.dataTransfer.getData(DND_ASSET_ID)
      if (existingAssetId) {
        const outcome = dropExistingAsset(existingAssetId, position)
        if (!outcome) return
        if (outcome.status === 'exists') {
          showToast('该资源已在当前画布')
          selectNode(outcome.viewNodeId, outcome.assetId)
          useUiStore.getState().requestFocus(outcome.assetId, outcome.viewNodeId)
          return
        }
        selectNode(outcome.viewNodeId, outcome.assetId)
        const existingName = assets[outcome.assetId]?.name ?? '资源'
        showToast(`已将「${existingName}」放置到当前画布`)
      }
    },
    [
      assets,
      createAssetFromTemplateAndDrop,
      dropExistingAsset,
      screenToFlowPosition,
      selectNode,
      showToast,
      templateResources
    ]
  )

  const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    if (
      event.dataTransfer.types.includes(DND_TEMPLATE_ID) ||
      event.dataTransfer.types.includes(DND_ASSET_ID)
    ) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }
  }, [])

  const handleCreateAtCenter = useCallback(() => {
    const rect = wrapperRef.current?.getBoundingClientRect()
    const center = rect
      ? screenToFlowPosition({
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2
        })
      : { x: 120, y: 120 }
    const created = createBlankAssetAndDrop({ x: center.x - 116, y: center.y - 40 })
    selectNode(created.viewNodeId, created.assetId)
    showToast('已新建空白资源')
  }, [createBlankAssetAndDrop, screenToFlowPosition, selectNode, showToast])

  const handleEnterOrCreateChild = useCallback(
    (assetId: string) => {
      const targetAsset = assets[assetId]
      const hadChild = Boolean(targetAsset?.childCanvasId)
      setCanvasViewport(activeCanvasId, getViewport())
      const childId = ensureChildCanvas(assetId)
      enterSubCanvas(childId)
      if (!hadChild && targetAsset) {
        showToast(`已创建「${targetAsset.name}」内部子画布`)
      }
    },
    [
      activeCanvasId,
      assets,
      ensureChildCanvas,
      enterSubCanvas,
      getViewport,
      setCanvasViewport,
      showToast
    ]
  )

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }

      const mod = event.ctrlKey || event.metaKey
      if (event.key === 'Tab') {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.shiftKey ||
          event.altKey ||
          mod ||
          target?.closest('button, a[href], [role="button"], [role="combobox"]') ||
          document.querySelector('[aria-modal="true"]')
        ) {
          return
        }
        event.preventDefault()
        if (!event.repeat) {
          const { canvasInteractionMode } = useUiStore.getState()
          setCanvasInteractionMode(canvasInteractionMode === 'pan' ? 'select' : 'pan')
        }
        return
      }

      if (mod && event.key.toLowerCase() === 'c') {
        if (!activeCanvas) return
        const selectedIds = getNodes()
          .filter((node) => node.selected && isAssetFlowNode(node))
          .map((node) => node.id)
        const ids =
          selectedIds.length > 0 ? selectedIds : selectedViewNodeId ? [selectedViewNodeId] : []
        if (ids.length === 0) return
        const nodeMap = new Map(activeCanvas.nodes.map((n) => [n.id, n]))
        const copied = ids
          .map((id) => nodeMap.get(id))
          .filter((n): n is NonNullable<typeof n> => Boolean(n))
          .map((n) => {
            const abs = getNodeAbsolutePosition(n.id, nodeMap)
            return { assetId: n.assetId, x: abs.x, y: abs.y }
          })
        if (copied.length > 0) {
          event.preventDefault()
          setCopiedViewNodes(copied)
          showToast(`已复制 ${copied.length} 个资源节点`)
        }
        return
      }

      if (mod && event.key.toLowerCase() === 'v') {
        if (copiedViewNodes.length === 0) return
        event.preventDefault()
        const toDuplicate: Array<{ assetId: string; position: { x: number; y: number } }> = []
        let reusedCount = 0
        let lastCreated: { assetId: string; viewNodeId: string } | null = null

        for (const item of copiedViewNodes) {
          const dropped = dropExistingAsset(item.assetId, { x: item.x + 36, y: item.y + 36 })
          if (dropped?.status === 'created') {
            reusedCount += 1
            lastCreated = { assetId: dropped.assetId, viewNodeId: dropped.viewNodeId }
          } else {
            toDuplicate.push({
              assetId: item.assetId,
              position: { x: item.x + 36, y: item.y + 36 }
            })
          }
        }
        const cloned = toDuplicate.length > 0 ? duplicateAssetsAndDrop(toDuplicate) : []
        if (cloned.length > 0) {
          lastCreated = cloned[cloned.length - 1]
        }
        if (lastCreated) {
          selectNode(lastCreated.viewNodeId, lastCreated.assetId)
        }
        showToast(
          cloned.length > 0
            ? `已粘贴并克隆 ${cloned.length} 个新资源${reusedCount > 0 ? `（复用 ${reusedCount} 个）` : ''}`
            : `已将 ${reusedCount} 个资源放置到当前画布`
        )
        return
      }

      if (mod && event.key.toLowerCase() === 'd') {
        if (!activeCanvas) return
        const selectedIds = getNodes()
          .filter((node) => node.selected && isAssetFlowNode(node))
          .map((node) => node.id)
        const ids =
          selectedIds.length > 0 ? selectedIds : selectedViewNodeId ? [selectedViewNodeId] : []
        if (ids.length === 0) return
        event.preventDefault()
        const nodeMap = new Map(activeCanvas.nodes.map((n) => [n.id, n]))
        const items = ids
          .map((id) => nodeMap.get(id))
          .filter((n): n is NonNullable<typeof n> => Boolean(n))
          .map((n) => {
            const abs = getNodeAbsolutePosition(n.id, nodeMap)
            return { assetId: n.assetId, position: { x: abs.x + 36, y: abs.y + 36 } }
          })
        const cloned = duplicateAssetsAndDrop(items)
        if (cloned.length === 1) {
          selectNode(cloned[0].viewNodeId, cloned[0].assetId)
        } else if (cloned.length > 1) {
          setSelectedViewNodeIds(cloned.map((c) => c.viewNodeId))
        }
        if (cloned.length > 0) {
          showToast(`已克隆 ${cloned.length} 个资源节点`)
        }
        return
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        const selectedFlowNodes = getNodes().filter((node) => node.selected)
        const selectedAnnIds = selectedFlowNodes
          .filter((node) => node.id.startsWith('ann-'))
          .map((node) => node.id.slice(4))
        for (const annId of selectedAnnIds) {
          deleteAnnotation(annId)
        }

        const selectedNodeIds = selectedFlowNodes
          .filter((node) => !node.id.startsWith('ann-'))
          .map((node) => node.id)
        const nodeIdsToDelete =
          selectedNodeIds.length > 0
            ? selectedNodeIds
            : selectedAnnIds.length === 0 && selectedViewNodeId
              ? [selectedViewNodeId]
              : []
        if (nodeIdsToDelete.length > 0) {
          event.preventDefault()
          handleDeleteNodes(nodeIdsToDelete)
          return
        }
        if (selectedAnnIds.length > 0) {
          event.preventDefault()
          showToast('已删除画布标注')
          return
        }

        const selectedEdgeIds = getEdges()
          .filter((edge) => edge.selected)
          .map((edge) => edge.id)
        const edgeIdsToDelete =
          selectedEdgeIds.length > 0
            ? selectedEdgeIds
            : selectedViewEdgeId
              ? [selectedViewEdgeId]
              : []
        if (edgeIdsToDelete.length > 0) {
          event.preventDefault()
          handleDeleteEdges(edgeIdsToDelete)
        }
      }
    },
    [
      activeCanvas,
      copiedViewNodes,
      deleteAnnotation,
      dropExistingAsset,
      duplicateAssetsAndDrop,
      getEdges,
      getNodes,
      handleDeleteEdges,
      handleDeleteNodes,
      selectNode,
      selectedViewEdgeId,
      selectedViewNodeId,
      setCopiedViewNodes,
      setCanvasInteractionMode,
      setSelectedViewNodeIds,
      showToast
    ]
  )

  const traceAnchorName = traceAnchorAssetId ? assets[traceAnchorAssetId]?.name : undefined
  const isFiltered = Boolean(activeLayerFilter || activeRelationFilter)

  const selectedBatchAssetIds = useMemo(() => {
    if (!activeCanvas || selectedViewNodeIds.length < 2) return []
    const nodeMap = new Map(activeCanvas.nodes.map((n) => [n.id, n]))
    return Array.from(
      new Set(
        selectedViewNodeIds
          .map((id) => nodeMap.get(id)?.assetId)
          .filter((id): id is string => Boolean(id))
      )
    )
  }, [activeCanvas, selectedViewNodeIds])

  const handleNodeDrag = useCallback<OnNodeDrag<AnyFlowNode>>(
    (_event, node, draggedNodes) => {
      if (
        !activeCanvas ||
        !isAssetFlowNode(node) ||
        draggedNodes.some((item) => item.type === 'archZone')
      ) {
        setSnapGuides({ vertical: [], horizontal: [] })
        return
      }
      const snap = computeSnapGuides(node.id, node.position, activeCanvas.nodes, assets, 6)
      if (snap.verticalGuides.length > 0 || snap.horizontalGuides.length > 0) {
        moveViewNodes([{ id: node.id, position: snap.snappedPosition }])
      }
      const rect = wrapperRef.current?.getBoundingClientRect()
      if (!rect) return
      const vertical = snap.verticalGuides.map(
        (flowX) => flowToScreenPosition({ x: flowX, y: 0 }).x - rect.left
      )
      const horizontal = snap.horizontalGuides.map(
        (flowY) => flowToScreenPosition({ x: 0, y: flowY }).y - rect.top
      )
      setSnapGuides({ vertical, horizontal })
    },
    [activeCanvas, assets, flowToScreenPosition, moveViewNodes]
  )

  const handleAlignSelected = (mode: Parameters<typeof computeAlignUpdates>[1]): void => {
    if (!activeCanvas || selectedViewNodeIds.length < 2) return
    const updates = computeAlignUpdates(selectedViewNodeIds, mode, activeCanvas.nodes, assets)
    batchMoveViewNodes(updates)
  }

  const handleDistributeSelected = (mode: Parameters<typeof computeDistributeUpdates>[1]): void => {
    if (!activeCanvas || selectedViewNodeIds.length < 3) return
    const updates = computeDistributeUpdates(selectedViewNodeIds, mode, activeCanvas.nodes, assets)
    batchMoveViewNodes(updates)
  }

  return (
    <main
      id="arch-canvas-viewport"
      ref={wrapperRef}
      aria-label={activeCanvas?.name ?? '主画布'}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      className="canvas relative min-w-0 flex-1 focus:outline-none"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        deleteKeyCode={null}
        fitView={false}
        selectionOnDrag={canvasInteractionMode === 'select'}
        panOnDrag={canvasInteractionMode === 'pan'}
        selectionMode={SelectionMode.Partial}
        multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
        connectionMode={ConnectionMode.Loose}
        isValidConnection={(connection) => connection.source !== connection.target}
        elevateEdgesOnSelect
        reconnectRadius={6}
        defaultViewport={activeCanvas?.viewport ?? { x: 40, y: 40, zoom: 1 }}
        onNodesChange={handleNodesChange}
        onNodeDragStart={(_event, node) => {
          if (isAssetFlowNode(node) || node.type === 'archZone') beginNodeDrag()
        }}
        onNodeDrag={handleNodeDrag}
        onNodeDragStop={(_event, node, draggedNodes) => {
          setSnapGuides({ vertical: [], horizontal: [] })
          const movedZone = draggedNodes.some((item) => item.type === 'archZone')
          if (isAssetFlowNode(node) && !movedZone) {
            finalizeNodeDrag(node.id, draggedNodes)
          } else {
            endNodeDrag(movedZone ? getNodes().filter(isAssetFlowNode) : [])
          }
        }}
        onNodeClick={(_event, node) => {
          setContextMenu(null)
          setEdgePopover(null)
          setConnectCreate(null)
          if (isAssetFlowNode(node)) {
            selectNode(node.id, node.data.assetId)
          }
        }}
        onNodeDoubleClick={(_event, node) => {
          if (!isAssetFlowNode(node)) return
          const asset = assets[node.data.assetId]
          if (asset?.childCanvasId) {
            setCanvasViewport(activeCanvasId, getViewport())
            enterSubCanvas(asset.childCanvasId)
          }
        }}
        onConnect={handleConnect}
        onConnectStart={handleConnectStart}
        onConnectEnd={handleConnectEnd}
        onReconnectStart={() => {
          reconnectingRef.current = true
        }}
        onReconnect={(edge, connection) => {
          const relationId = reconnectViewEdge(edge.id, {
            sourceViewNodeId: connection.source,
            targetViewNodeId: connection.target,
            sourceHandle: connection.sourceHandle ?? undefined,
            targetHandle: connection.targetHandle ?? undefined
          })
          if (relationId) selectEdge(edge.id, relationId)
        }}
        onReconnectEnd={() => {
          reconnectingRef.current = false
        }}
        onEdgeClick={(_event, edge) => {
          setEdgePopover(null)
          setConnectCreate(null)
          if (edge.data?.relationId) {
            selectEdge(edge.id, edge.data.relationId)
          }
        }}
        onMoveEnd={(_event, viewport) => setCanvasViewport(activeCanvasId, viewport)}
        onPaneClick={() => {
          wrapperRef.current?.focus({ preventScroll: true })
          clearSelection()
          clearTrace()
          setSelectedAnnotationIds(new Set())
          setContextMenu(null)
          setEdgePopover(null)
          setConnectCreate(null)
        }}
        onPaneContextMenu={(event) => {
          event.preventDefault()
          const rect = wrapperRef.current?.getBoundingClientRect()
          setContextMenu({
            canvasId: activeCanvasId,
            x: event.clientX - (rect?.left ?? 0),
            y: event.clientY - (rect?.top ?? 0),
            clientX: event.clientX,
            clientY: event.clientY
          })
        }}
        onNodeContextMenu={(event, node) => {
          event.preventDefault()
          if (!isAssetFlowNode(node)) return
          const rect = wrapperRef.current?.getBoundingClientRect()
          selectNode(node.id, node.data.assetId)
          setContextMenu({
            canvasId: activeCanvasId,
            x: event.clientX - (rect?.left ?? 0),
            y: event.clientY - (rect?.top ?? 0),
            clientX: event.clientX,
            clientY: event.clientY,
            viewNodeId: node.id,
            assetId: node.data.assetId
          })
        }}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--grid-dot)" />
        <Controls showInteractive={false} position="bottom-left" />
      </ReactFlow>

      {(snapGuides.vertical.length > 0 || snapGuides.horizontal.length > 0) && (
        <svg
          data-export-ignore="true"
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
        >
          {snapGuides.vertical.map((x, idx) => (
            <line
              key={`v-${idx}`}
              x1={x}
              y1={0}
              x2={x}
              y2="100%"
              stroke="#2563eb"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
          ))}
          {snapGuides.horizontal.map((y, idx) => (
            <line
              key={`h-${idx}`}
              x1={0}
              y1={y}
              x2="100%"
              y2={y}
              stroke="#2563eb"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
          ))}
        </svg>
      )}

      {/* 左下角：平移/框选模式切换 */}
      <div data-export-ignore="true" className="absolute bottom-3 left-14 z-20 flex items-center">
        <div
          role="group"
          aria-label="画布交互模式"
          aria-keyshortcuts="Tab"
          className="flex items-center rounded-lg border border-line bg-panel/95 p-0.5 text-[11px] shadow-sm"
        >
          <button
            type="button"
            title="拖拽画布平移（Tab 切换模式，按住 Shift 可临时框选）"
            aria-pressed={canvasInteractionMode === 'pan'}
            onClick={() => setCanvasInteractionMode('pan')}
            className={`inline-flex h-6 items-center gap-1 rounded px-2 font-medium transition-colors ${
              canvasInteractionMode === 'pan' ? 'bg-accent text-white' : 'text-muted hover:text-ink'
            }`}
          >
            <Hand size={12} aria-hidden="true" />
            <span>平移</span>
          </button>
          <button
            type="button"
            title="拖拽框选多个节点（Tab 切换模式）"
            aria-pressed={canvasInteractionMode === 'select'}
            onClick={() => setCanvasInteractionMode('select')}
            className={`inline-flex h-6 items-center gap-1 rounded px-2 font-medium transition-colors ${
              canvasInteractionMode === 'select'
                ? 'bg-accent text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            <BoxSelect size={12} aria-hidden="true" />
            <span>框选</span>
          </button>
        </div>
      </div>

      {/* 多选批量对齐与操作悬浮栏 */}
      {selectedViewNodeIds.length >= 2 && (
        <div
          data-export-ignore="true"
          className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center"
        >
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-xl border border-line bg-panel/95 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-md">
            <span className="px-1.5 font-medium text-accent">
              已选 {selectedViewNodeIds.length} 项
            </span>
            <span className="h-4 w-px bg-line" />
            <button
              type="button"
              title="左对齐"
              className="rounded p-1.5 text-ink hover:bg-workspace hover:text-accent"
              onClick={() => handleAlignSelected('left')}
            >
              <AlignStartVertical size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              title="水平居中对齐"
              className="rounded p-1.5 text-ink hover:bg-workspace hover:text-accent"
              onClick={() => handleAlignSelected('centerX')}
            >
              <AlignCenterVertical size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              title="右对齐"
              className="rounded p-1.5 text-ink hover:bg-workspace hover:text-accent"
              onClick={() => handleAlignSelected('right')}
            >
              <AlignEndVertical size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              title="顶部对齐"
              className="rounded p-1.5 text-ink hover:bg-workspace hover:text-accent"
              onClick={() => handleAlignSelected('top')}
            >
              <AlignStartHorizontal size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              title="垂直居中对齐"
              className="rounded p-1.5 text-ink hover:bg-workspace hover:text-accent"
              onClick={() => handleAlignSelected('centerY')}
            >
              <AlignCenterHorizontal size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              title="底部对齐"
              className="rounded p-1.5 text-ink hover:bg-workspace hover:text-accent"
              onClick={() => handleAlignSelected('bottom')}
            >
              <AlignEndHorizontal size={14} aria-hidden="true" />
            </button>
            {selectedViewNodeIds.length >= 3 && (
              <>
                <span className="h-4 w-px bg-line" />
                <button
                  type="button"
                  title="水平等距分布"
                  className="rounded p-1.5 text-ink hover:bg-workspace hover:text-accent"
                  onClick={() => handleDistributeSelected('horizontal')}
                >
                  <AlignHorizontalDistributeCenter size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="垂直等距分布"
                  className="rounded p-1.5 text-ink hover:bg-workspace hover:text-accent"
                  onClick={() => handleDistributeSelected('vertical')}
                >
                  <AlignVerticalDistributeCenter size={14} aria-hidden="true" />
                </button>
              </>
            )}
            <span className="h-4 w-px bg-line" />
            <select
              aria-label="批量修改层级"
              defaultValue=""
              onChange={(e) => {
                const layer = e.target.value as ArchLayer | ''
                if (!layer) return
                batchUpdateAssetLayer(selectedBatchAssetIds, layer)
                showToast(
                  `已将 ${selectedBatchAssetIds.length} 个资产切换至「${ARCH_LAYER_META[layer].label}」`
                )
                e.target.value = ''
              }}
              className="h-7 rounded border border-line bg-workspace px-1.5 text-[11px] text-ink outline-none"
            >
              <option value="" disabled>
                批量改层级...
              </option>
              {ARCH_LAYERS.map((meta) => (
                <option key={meta.layer} value={meta.layer}>
                  {meta.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              title="批量删除所选"
              className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
              onClick={() => handleDeleteNodes(selectedViewNodeIds)}
            >
              <Trash2 size={12} aria-hidden="true" />
              删除
            </button>
          </div>
        </div>
      )}

      {isFiltered && selectedViewNodeIds.length < 2 && (
        <div
          data-export-ignore="true"
          className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center"
        >
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-accent/40 bg-panel/95 px-3.5 py-1 text-xs shadow-md">
            <span className="text-ink">当前处于视角过滤显示模式</span>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-workspace px-2 py-0.5 text-[11px] text-accent hover:bg-accent-soft"
              onClick={clearPerspectiveFilter}
            >
              <FilterX size={11} aria-hidden="true" />
              显示全部
            </button>
          </div>
        </div>
      )}

      {traceAnchorName && (
        <div
          data-export-ignore="true"
          className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center"
        >
          <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-accent/40 bg-panel/95 px-3.5 py-1.5 text-xs shadow-md">
            <GitBranch size={13} className="text-accent" aria-hidden="true" />
            <span>
              正在溯源：<strong className="font-medium text-ink">{traceAnchorName}</strong>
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

      <div
        data-export-ignore="true"
        className="pointer-events-none absolute right-4 top-4 z-10 flex items-center gap-1.5"
      >
        <button
          type="button"
          title="新增逻辑分区框（VPC / 安全域，不计入资产台账）"
          className="pointer-events-auto inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-ink shadow-sm hover:border-accent hover:text-accent"
          onClick={() => {
            const rect = wrapperRef.current?.getBoundingClientRect()
            const pos = rect
              ? screenToFlowPosition({
                  x: rect.left + rect.width / 2 - 220,
                  y: rect.top + rect.height / 2 - 140
                })
              : { x: 80, y: 80 }
            addAnnotation('zone', pos)
            showToast('已添加逻辑分区框')
          }}
        >
          <Shield size={13} aria-hidden="true" />
          <span className="hidden sm:inline">分区框</span>
        </button>

        <button
          type="button"
          title="新增画布架构便签"
          className="pointer-events-auto inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-ink shadow-sm hover:border-accent hover:text-accent"
          onClick={() => {
            const rect = wrapperRef.current?.getBoundingClientRect()
            const pos = rect
              ? screenToFlowPosition({
                  x: rect.left + rect.width / 2,
                  y: rect.top + rect.height / 2
                })
              : { x: 120, y: 120 }
            addAnnotation('note', pos)
            showToast('已添加架构便签')
          }}
        >
          <StickyNote size={13} aria-hidden="true" />
          <span className="hidden sm:inline">便签</span>
        </button>

        <button
          type="button"
          className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-xs font-medium text-ink shadow-sm hover:border-accent hover:text-accent"
          onClick={handleCreateAtCenter}
        >
          <Plus size={14} aria-hidden="true" />
          新建资源
        </button>
      </div>

      {nodes.length === 0 && (
        <div
          data-export-ignore="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <div className="rounded-xl border border-dashed border-line bg-panel/85 px-6 py-5 text-center shadow-sm">
            <p className="text-sm font-medium text-ink">
              从左侧「模板库」或「本方案资源」拖拽到画布
            </p>
            <p className="mt-1 text-xs text-muted">或右键画布 / 点击右上角「新建资源」开始设计</p>
          </div>
        </div>
      )}

      {connectCreate && connectCreate.canvasId === activeCanvasId && (
        <div
          data-export-ignore="true"
          data-overlay-keep="true"
          style={{ left: connectCreate.x, top: connectCreate.y }}
          onClick={(e) => e.stopPropagation()}
          className="absolute z-30 w-64 rounded-xl border border-line bg-panel p-3 text-xs shadow-xl"
        >
          <div className="mb-2 font-semibold text-ink">拉线快建关联节点</div>
          <input
            type="text"
            value={connectCreateName}
            onChange={(e) => setConnectCreateName(e.target.value)}
            placeholder="输入节点名称（可选）"
            className="mb-2 h-7 w-full rounded border border-line bg-workspace px-2 text-xs text-ink outline-none focus:border-accent"
            autoFocus
          />
          <div className="grid grid-cols-2 gap-1.5">
            {ARCH_LAYERS.map((meta) => {
              const Icon = meta.icon
              return (
                <button
                  key={meta.layer}
                  type="button"
                  className="flex items-center gap-1.5 rounded-md border border-line bg-workspace/60 px-2 py-1.5 text-left text-[11px] font-medium text-ink hover:border-accent hover:bg-accent-soft hover:text-accent"
                  onClick={() => {
                    const created = createAssetByLayerAndDrop(
                      meta.layer,
                      {
                        x: connectCreate.flowPos.x - 116,
                        y: connectCreate.flowPos.y - 40
                      },
                      connectCreateName
                    )
                    const rel = connectViewNodes({
                      sourceViewNodeId: connectCreate.sourceViewNodeId,
                      targetViewNodeId: created.viewNodeId,
                      sourceHandle: connectCreate.sourceHandle
                    })
                    setConnectCreate(null)
                    if (rel) {
                      selectEdge(rel.viewEdgeId, rel.relationId)
                    } else {
                      selectNode(created.viewNodeId, created.assetId)
                    }
                    showToast(`已快建「${meta.shortLabel}」节点并建立连线`)
                  }}
                >
                  <Icon size={12} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{meta.shortLabel}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {edgePopover && edgePopover.canvasId === activeCanvasId && (
        <EdgePresetPopover
          x={edgePopover.x}
          y={edgePopover.y}
          onSelect={(tpl) => {
            applyEdgeTemplate(edgePopover.relationId, tpl)
            selectEdge(edgePopover.viewEdgeId, edgePopover.relationId)
            setEdgePopover(null)
            showToast(`已应用连线预设「${tpl.name}」`)
          }}
          onClose={() => setEdgePopover(null)}
        />
      )}

      {contextMenu && contextMenu.canvasId === activeCanvasId && (
        <div
          data-export-ignore="true"
          data-overlay-keep="true"
          ref={(menu) => {
            if (!menu) return
            const canvas = wrapperRef.current!
            menu.style.left = `${Math.min(contextMenu.x, canvas.clientWidth - menu.offsetWidth)}px`
            menu.style.top = `${Math.min(contextMenu.y, canvas.clientHeight - menu.offsetHeight)}px`
          }}
          className="absolute z-30 min-w-[164px] rounded-lg border border-line bg-panel py-1 text-xs shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.viewNodeId && contextMenu.assetId ? (
            <>
              <button
                type="button"
                className="flex w-full items-center px-3 py-1.5 text-left hover:bg-workspace"
                onClick={() => {
                  selectNode(contextMenu.viewNodeId!, contextMenu.assetId!)
                  setContextMenu(null)
                }}
              >
                查看并编辑属性
              </button>
              <button
                type="button"
                className="flex w-full items-center px-3 py-1.5 text-left hover:bg-workspace"
                onClick={() => {
                  toggleTrace(contextMenu.assetId!)
                  setContextMenu(null)
                }}
              >
                {traceAnchorAssetId === contextMenu.assetId ? '退出链路溯源' : '一键溯源全链路'}
              </button>
              <button
                type="button"
                className="flex w-full items-center px-3 py-1.5 text-left hover:bg-workspace"
                onClick={() => {
                  const targetAssetId = contextMenu.assetId!
                  setContextMenu(null)
                  handleEnterOrCreateChild(targetAssetId)
                }}
              >
                {assets[contextMenu.assetId]?.childCanvasId
                  ? '进入内部子画布'
                  : '创建内部详情子画布'}
              </button>
              <div className="my-1 border-t border-line" />
              <button
                type="button"
                className="flex w-full items-center px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50"
                onClick={() => {
                  const targetId = contextMenu.viewNodeId!
                  setContextMenu(null)
                  handleDeleteNodes([targetId])
                }}
              >
                删除节点
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="flex w-full items-center px-3 py-1.5 text-left hover:bg-workspace"
                onClick={() => {
                  const pos = screenToFlowPosition({
                    x: contextMenu.clientX,
                    y: contextMenu.clientY
                  })
                  const created = createBlankAssetAndDrop(pos)
                  selectNode(created.viewNodeId, created.assetId)
                  setContextMenu(null)
                  showToast('已新建空白资源')
                }}
              >
                在此新建空白资源
              </button>
              <button
                type="button"
                className="flex w-full items-center px-3 py-1.5 text-left hover:bg-workspace"
                onClick={() => {
                  const pos = screenToFlowPosition({
                    x: contextMenu.clientX,
                    y: contextMenu.clientY
                  })
                  addAnnotation('zone', pos)
                  setContextMenu(null)
                  showToast('已新建逻辑分区框')
                }}
              >
                在此新建分区框 (VPC/安全域)
              </button>
              <button
                type="button"
                className="flex w-full items-center px-3 py-1.5 text-left hover:bg-workspace"
                onClick={() => {
                  const pos = screenToFlowPosition({
                    x: contextMenu.clientX,
                    y: contextMenu.clientY
                  })
                  addAnnotation('note', pos)
                  setContextMenu(null)
                  showToast('已新建架构便签')
                }}
              >
                在此新建架构便签
              </button>
              <button
                type="button"
                className="flex w-full items-center px-3 py-1.5 text-left hover:bg-workspace"
                onClick={() => {
                  void fitView({ duration: 220 })
                  setContextMenu(null)
                }}
              >
                适应画布显示
              </button>
            </>
          )}
        </div>
      )}
    </main>
  )
}
