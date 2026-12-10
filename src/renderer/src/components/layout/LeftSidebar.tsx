import { useReactFlow } from '@xyflow/react'
import {
  Boxes,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  FileSpreadsheet,
  Layers3,
  Library,
  Plus,
  Search,
  Trash2
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ResourceTemplate } from '../../../../shared/schema'
import {
  ARCH_LAYER_META,
  DND_ASSET_ID,
  DND_TEMPLATE_ID,
  getAssetUsageMap
} from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useTemplateStore } from '../../store/templateStore'
import { useUiStore, type LeftSidebarTab } from '../../store/uiStore'
import {
  buildOutlineTree,
  findCanvasPath,
  type OutlineCanvasNode
} from '../../utils/canvasGeometry'

const sections: Array<{
  id: LeftSidebarTab
  label: string
  icon: typeof Library
}> = [
  { id: 'templates', label: '模板库', icon: Library },
  { id: 'assets', label: '本方案资源', icon: Boxes },
  { id: 'outline', label: '层级大纲', icon: Layers3 }
]

export function LeftSidebar(): React.JSX.Element {
  const { getViewport } = useReactFlow()
  const activeTab = useUiStore((state) => state.leftTab)
  const setActiveTab = useUiStore((state) => state.setLeftTab)
  const selectedAssetId = useUiStore((state) => state.selectedAssetId)
  const selectNode = useUiStore((state) => state.selectNode)
  const requestFocus = useUiStore((state) => state.requestFocus)
  const jumpToCanvasPath = useUiStore((state) => state.jumpToCanvasPath)
  const openExcelModal = useUiStore((state) => state.openExcelModal)
  const openTemplateModal = useUiStore((state) => state.openTemplateModal)
  const showToast = useUiStore((state) => state.showToast)

  const groups = useTemplateStore((state) => state.groups)
  const resources = useTemplateStore((state) => state.resources)
  const loading = useTemplateStore((state) => state.loading)
  const error = useTemplateStore((state) => state.error)
  const loadTemplates = useTemplateStore((state) => state.load)
  const deleteResource = useTemplateStore((state) => state.deleteResource)
  const deleteGroup = useTemplateStore((state) => state.deleteGroup)

  const project = useProjectStore((state) => state.project)
  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const setCanvasViewport = useProjectStore((state) => state.setCanvasViewport)
  const createAssetFromTemplateAndDrop = useProjectStore(
    (state) => state.createAssetFromTemplateAndDrop
  )

  const [templateQuery, setTemplateQuery] = useState('')
  const [assetQuery, setAssetQuery] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [collapsedCanvases, setCollapsedCanvases] = useState<Record<string, boolean>>({})

  const usageMap = useMemo(() => getAssetUsageMap(project), [project])

  const filteredGroupedTemplates = useMemo(() => {
    const q = templateQuery.trim().toLowerCase()
    const matchesTemplate = (tpl: ResourceTemplate, groupName: string): boolean => {
      if (!q) return true
      if (tpl.name.toLowerCase().includes(q)) return true
      if (tpl.summary.toLowerCase().includes(q)) return true
      if (groupName.toLowerCase().includes(q)) return true
      return tpl.defaultProperties.some(
        (prop) => prop.key.toLowerCase().includes(q) || prop.value.toLowerCase().includes(q)
      )
    }

    const byGroup = new Map<string, ResourceTemplate[]>()
    for (const tpl of resources) {
      const list = byGroup.get(tpl.groupId) ?? []
      list.push(tpl)
      byGroup.set(tpl.groupId, list)
    }

    const result: Array<{ id: string; name: string; items: ResourceTemplate[] }> = []
    for (const group of groups) {
      const allItems = byGroup.get(group.id) ?? []
      const matched = allItems.filter((tpl) => matchesTemplate(tpl, group.name))
      if (!q || matched.length > 0) {
        result.push({ id: group.id, name: group.name, items: matched })
      }
    }
    return result
  }, [groups, resources, templateQuery])

  const allAssets = useMemo(() => Object.values(project.assets), [project.assets])

  const filteredAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase()
    if (!q) return allAssets
    return allAssets.filter((asset) => {
      if (asset.name.toLowerCase().includes(q)) return true
      if (asset.summary.toLowerCase().includes(q)) return true
      return asset.properties.some(
        (prop) => prop.key.toLowerCase().includes(q) || prop.value.toLowerCase().includes(q)
      )
    })
  }, [allAssets, assetQuery])

  const outlineTree = useMemo(() => buildOutlineTree(project), [project])

  const handleQuickAddTemplate = (tpl: ResourceTemplate): void => {
    const activeCanvas = project.canvases[activeCanvasId]
    const count = activeCanvas?.nodes.length ?? 0
    const created = createAssetFromTemplateAndDrop(tpl, {
      x: 120 + (count % 4) * 56,
      y: 100 + Math.floor(count / 4) * 56
    })
    selectNode(created.viewNodeId, created.assetId)
    showToast(`已添加「${tpl.name}」到画布`)
  }

  const handleDeleteTemplate = async (tpl: ResourceTemplate): Promise<void> => {
    try {
      await deleteResource(tpl.id)
      showToast(`已删除模板「${tpl.name}」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除模板失败')
    }
  }

  const handleDeleteGroup = async (groupId: string, name: string): Promise<void> => {
    try {
      await deleteGroup(groupId)
      showToast(`已删除空分组「${name}」`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除分组失败')
    }
  }

  const handleFocusAsset = (assetId: string): void => {
    const currentCanvas = project.canvases[activeCanvasId]
    const inCurrent = currentCanvas?.nodes.find((node) => node.assetId === assetId)
    if (inCurrent) {
      requestFocus(assetId, inCurrent.id)
      return
    }
    for (const canvas of Object.values(project.canvases)) {
      const hit = canvas.nodes.find((node) => node.assetId === assetId)
      if (hit) {
        setCanvasViewport(activeCanvasId, getViewport())
        jumpToCanvasPath(findCanvasPath(project, canvas.id))
        requestFocus(assetId, hit.id)
        return
      }
    }
    requestFocus(assetId)
  }

  const handleJumpToOutlineNode = (path: string[], assetId?: string, viewNodeId?: string): void => {
    const targetCanvasId = path[path.length - 1]
    if (targetCanvasId !== activeCanvasId) {
      setCanvasViewport(activeCanvasId, getViewport())
      jumpToCanvasPath(path)
    }
    if (assetId) {
      requestFocus(assetId, viewNodeId)
    }
  }

  const renderOutlineCanvas = (node: OutlineCanvasNode, depth: number): React.JSX.Element => {
    const isActiveCanvas = node.canvasId === activeCanvasId
    const isCollapsed = Boolean(collapsedCanvases[node.canvasId])

    return (
      <div key={node.canvasId} className={depth > 0 ? 'ml-3 border-l border-line pl-2' : ''}>
        <div
          className={`flex items-center gap-1 rounded-md px-1.5 py-1 text-xs ${
            isActiveCanvas ? 'bg-accent-soft font-semibold text-accent' : 'hover:bg-workspace'
          }`}
        >
          <button
            type="button"
            aria-label={isCollapsed ? '展开画布' : '收起画布'}
            className="rounded p-0.5 text-muted hover:text-ink"
            onClick={() =>
              setCollapsedCanvases((prev) => ({
                ...prev,
                [node.canvasId]: !prev[node.canvasId]
              }))
            }
          >
            {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
          </button>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center justify-between gap-1 text-left"
            onClick={() => handleJumpToOutlineNode(node.path)}
          >
            <span className="truncate">{node.canvasName}</span>
            <span className="shrink-0 text-[10px] text-muted">{node.items.length}</span>
          </button>
        </div>

        {!isCollapsed && node.items.length > 0 && (
          <ul className="mt-0.5 space-y-0.5 pl-3">
            {node.items.map((item) => {
              const meta = ARCH_LAYER_META[item.layer]
              const isSelected = selectedAssetId === item.assetId && isActiveCanvas
              return (
                <li key={item.viewNodeId}>
                  <button
                    type="button"
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs ${
                      isSelected ? 'bg-accent-soft font-medium text-accent' : 'hover:bg-workspace'
                    }`}
                    onClick={() =>
                      handleJumpToOutlineNode(node.path, item.assetId, item.viewNodeId)
                    }
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className={`size-1.5 shrink-0 rounded-full ${meta.dotClass}`} />
                      <span className="truncate">{item.name}</span>
                    </span>
                    {item.childCanvasTree && (
                      <CornerDownRight
                        size={11}
                        className="shrink-0 text-muted"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                  {item.childCanvasTree && renderOutlineCanvas(item.childCanvasTree, depth + 1)}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    )
  }

  return (
    <aside
      aria-label="方案导航"
      className="flex w-72 shrink-0 flex-col border-r border-line bg-panel"
    >
      <nav aria-label="资源分类" className="flex shrink-0 border-b border-line px-2">
        {sections.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={activeTab === id}
            className="h-11 flex-1 whitespace-nowrap border-b-2 border-transparent text-[13px] text-muted transition-colors hover:text-ink aria-pressed:border-accent aria-pressed:font-medium aria-pressed:text-accent"
            onClick={() => setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {activeTab === 'templates' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-2 border-b border-line p-3">
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-2.5 top-2.5 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={templateQuery}
                onChange={(e) => setTemplateQuery(e.target.value)}
                placeholder="搜索模板名、摘要或属性..."
                className="h-8 w-full rounded-md border border-line bg-workspace pl-8 pr-2.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="inline-flex h-7 items-center justify-center gap-1.5 rounded-md border border-line bg-panel px-2 text-xs font-medium hover:border-accent hover:text-accent"
                onClick={openExcelModal}
              >
                <FileSpreadsheet size={13} aria-hidden="true" />
                导入 Excel
              </button>
              <button
                type="button"
                className="inline-flex h-7 items-center justify-center gap-1.5 rounded-md border border-line bg-panel px-2 text-xs font-medium hover:border-accent hover:text-accent"
                onClick={() => openTemplateModal()}
              >
                <Plus size={13} aria-hidden="true" />
                新建模板
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-2.5">
            {error ? (
              <div role="alert" className="p-2 text-xs text-muted">
                无法加载模板库。{' '}
                <button
                  type="button"
                  className="text-accent hover:underline"
                  onClick={() => void loadTemplates()}
                >
                  重试
                </button>
              </div>
            ) : loading && resources.length === 0 ? (
              <p role="status" className="p-2 text-xs text-muted">
                正在加载模板库...
              </p>
            ) : filteredGroupedTemplates.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-muted">
                {resources.length === 0
                  ? '暂无模板，点击上方「导入 Excel」或「新建模板」'
                  : '没有匹配的模板'}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredGroupedTemplates.map((group) => {
                  const collapsed = Boolean(collapsedGroups[group.id]) && !templateQuery.trim()
                  return (
                    <section
                      key={group.id}
                      className="rounded-lg border border-line/70 bg-workspace/40"
                    >
                      <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-medium text-ink"
                          onClick={() =>
                            setCollapsedGroups((prev) => ({
                              ...prev,
                              [group.id]: !prev[group.id]
                            }))
                          }
                        >
                          {collapsed ? (
                            <ChevronRight size={13} className="shrink-0 text-muted" />
                          ) : (
                            <ChevronDown size={13} className="shrink-0 text-muted" />
                          )}
                          <span className="truncate">{group.name}</span>
                          <span className="shrink-0 text-[11px] text-muted">
                            {group.items.length}
                          </span>
                        </button>
                        {group.items.length === 0 && (
                          <button
                            type="button"
                            title="删除空分组"
                            className="rounded p-1 text-muted hover:text-rose-600"
                            onClick={() => void handleDeleteGroup(group.id, group.name)}
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {!collapsed && group.items.length > 0 && (
                        <ul className="space-y-1 px-1.5 pb-1.5">
                          {group.items.map((tpl) => {
                            const meta = ARCH_LAYER_META[tpl.layer]
                            const LayerIcon = meta.icon
                            return (
                              <li key={tpl.id}>
                                <div
                                  draggable
                                  onDragStart={(e) => {
                                    e.dataTransfer.setData(DND_TEMPLATE_ID, tpl.id)
                                    e.dataTransfer.effectAllowed = 'copy'
                                  }}
                                  className="group flex cursor-grab items-center justify-between gap-2 rounded-md border border-transparent bg-panel px-2 py-1.5 text-xs shadow-2xs transition-colors hover:border-line active:cursor-grabbing"
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    <span
                                      className={`size-1.5 shrink-0 rounded-full ${meta.dotClass}`}
                                    />
                                    <LayerIcon
                                      size={13}
                                      className="shrink-0 text-muted"
                                      aria-hidden="true"
                                    />
                                    <div className="min-w-0">
                                      <div className="truncate font-medium text-ink">
                                        {tpl.name}
                                      </div>
                                      {tpl.summary && (
                                        <div className="truncate text-[11px] text-muted">
                                          {tpl.summary}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                                    <button
                                      type="button"
                                      title="添加到当前画布"
                                      className="rounded p-1 text-muted hover:bg-accent-soft hover:text-accent"
                                      onClick={() => handleQuickAddTemplate(tpl)}
                                    >
                                      <Plus size={12} aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      title="删除模板"
                                      className="rounded p-1 text-muted hover:bg-rose-50 hover:text-rose-600"
                                      onClick={() => void handleDeleteTemplate(tpl)}
                                    >
                                      <Trash2 size={12} aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </section>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'assets' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-line p-3">
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-2.5 top-2.5 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={assetQuery}
                onChange={(e) => setAssetQuery(e.target.value)}
                placeholder="筛选本方案资源..."
                className="h-8 w-full rounded-md border border-line bg-workspace pl-8 pr-2.5 text-xs"
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-2.5">
            {filteredAssets.length === 0 ? (
              <p className="p-3 text-center text-xs text-muted">
                {allAssets.length === 0 ? '画布中还没有资源，可从模板库拖入' : '没有匹配的方案资源'}
              </p>
            ) : (
              <ul className="space-y-1">
                {filteredAssets.map((asset) => {
                  const meta = ARCH_LAYER_META[asset.layer]
                  const LayerIcon = meta.icon
                  const count = usageMap[asset.id] ?? 0
                  const isSelected = selectedAssetId === asset.id
                  return (
                    <li key={asset.id}>
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(DND_ASSET_ID, asset.id)
                          e.dataTransfer.effectAllowed = 'copy'
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                          isSelected ? 'bg-accent-soft text-accent' : 'hover:bg-workspace'
                        }`}
                        onClick={() => handleFocusAsset(asset.id)}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={`size-1.5 shrink-0 rounded-full ${meta.dotClass}`} />
                          <LayerIcon size={13} className="shrink-0 text-muted" aria-hidden="true" />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-ink">{asset.name}</div>
                            {asset.summary && (
                              <div className="truncate text-[11px] text-muted">{asset.summary}</div>
                            )}
                          </div>
                        </div>
                        {count > 1 && (
                          <span className="shrink-0 rounded bg-workspace px-1.5 py-0.5 font-mono text-[10px] text-muted">
                            ×{count}
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {activeTab === 'outline' && (
        <div className="min-h-0 flex-1 overflow-auto p-2.5">
          {!outlineTree ||
          (outlineTree.items.length === 0 && Object.keys(project.canvases).length <= 1) ? (
            <p className="p-3 text-center text-xs text-muted">当前方案暂无层级节点</p>
          ) : (
            renderOutlineCanvas(outlineTree, 0)
          )}
        </div>
      )}
    </aside>
  )
}
