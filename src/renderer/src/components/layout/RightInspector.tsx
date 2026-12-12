import { useReactFlow } from '@xyflow/react'
import { nanoid } from 'nanoid'
import {
  BookmarkPlus,
  CornerDownRight,
  GitBranch,
  Link2,
  Lock,
  LockOpen,
  MapPin,
  MoreHorizontal,
  Pin,
  Plus,
  RotateCcw,
  Server,
  Trash2,
  Unlink,
  Upload,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  ArchLayer,
  EdgeTemplate,
  Model3DPreset,
  RelationCategory,
  RelationEntity
} from '../../../../shared/schema'
import {
  ARCH_LAYERS,
  ARCH_LAYER_META,
  ASSET_TAG_COLOR_PRESETS,
  ASSET_TAG_LABEL_PRESETS,
  EDGE_COLOR_PRESETS,
  MODEL_3D_PRESET_OPTIONS,
  RELATION_CATEGORIES,
  RELATION_CATEGORY_META
} from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useTemplateStore } from '../../store/templateStore'
import { useUiStore } from '../../store/uiStore'
import { findCanvasPath } from '../../utils/canvasGeometry'
import { getRelationRouteType } from '../../utils/edgeRouting'
import { Select } from '../ui/Select'

export function RightInspector(): React.JSX.Element | null {
  const { getViewport } = useReactFlow()
  const selectedAssetId = useUiStore((state) => state.selectedAssetId)
  const selectedRelationId = useUiStore((state) => state.selectedRelationId)
  const selectedViewEdgeId = useUiStore((state) => state.selectedViewEdgeId)
  const traceAnchorAssetId = useUiStore((state) => state.traceAnchorAssetId)
  const clearSelection = useUiStore((state) => state.clearSelection)
  const openTemplateModal = useUiStore((state) => state.openTemplateModal)
  const openLinkTemplateModal = useUiStore((state) => state.openLinkTemplateModal)
  const toggleTrace = useUiStore((state) => state.toggleTrace)
  const jumpToCanvasPath = useUiStore((state) => state.jumpToCanvasPath)
  const enterSubCanvas = useUiStore((state) => state.enterSubCanvas)
  const requestFocus = useUiStore((state) => state.requestFocus)
  const showToast = useUiStore((state) => state.showToast)

  const project = useProjectStore((state) => state.project)
  const activeCanvasId = useProjectStore((state) => state.activeCanvasId)
  const setCanvasViewport = useProjectStore((state) => state.setCanvasViewport)
  const updateAsset = useProjectStore((state) => state.updateAsset)
  const toggleAssetContainer = useProjectStore((state) => state.toggleAssetContainer)
  const ensureChildCanvas = useProjectStore((state) => state.ensureChildCanvas)
  const updateRelation = useProjectStore((state) => state.updateRelation)
  const deleteViewEdges = useProjectStore((state) => state.deleteViewEdges)
  const undo = useProjectStore((state) => state.undo)

  const saveEdgeTemplate = useTemplateStore((state) => state.saveEdge)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const glbInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!moreMenuOpen) return
    const handleOutside = (event: MouseEvent): void => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setMoreMenuOpen(false)
      }
    }
    const handleEsc = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMoreMenuOpen(false)
    }
    window.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      window.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [moreMenuOpen])

  const asset = selectedAssetId ? project.assets[selectedAssetId] : undefined
  const relation = selectedRelationId ? project.relations[selectedRelationId] : undefined

  const hostedModules = useMemo(() => {
    if (!asset) return []
    return Object.values(project.assets).filter((item) => item.deployedOnAssetId === asset.id)
  }, [asset, project.assets])

  const appearingCanvases = useMemo(() => {
    if (!asset) return []
    return Object.values(project.canvases)
      .filter((canvas) => canvas.nodes.some((node) => node.assetId === asset.id))
      .map((canvas) => ({
        id: canvas.id,
        name: canvas.name,
        viewNodeId: canvas.nodes.find((node) => node.assetId === asset.id)?.id
      }))
  }, [asset, project.canvases])

  const jumpToAsset = (targetAssetId: string, targetCanvasId?: string): void => {
    if (targetCanvasId) {
      if (targetCanvasId !== activeCanvasId) {
        setCanvasViewport(activeCanvasId, getViewport())
        jumpToCanvasPath(findCanvasPath(project, targetCanvasId))
      }
      requestFocus(targetAssetId)
      return
    }

    const currentCanvas = project.canvases[activeCanvasId]
    if (currentCanvas?.nodes.some((node) => node.assetId === targetAssetId)) {
      requestFocus(targetAssetId)
      return
    }
    const foundCanvas = Object.values(project.canvases).find((canvas) =>
      canvas.nodes.some((node) => node.assetId === targetAssetId)
    )
    if (foundCanvas) {
      setCanvasViewport(activeCanvasId, getViewport())
      jumpToCanvasPath(findCanvasPath(project, foundCanvas.id))
      requestFocus(targetAssetId)
    }
  }

  if (relation && selectedViewEdgeId) {
    const srcAsset = project.assets[relation.sourceAssetId]
    const dstAsset = project.assets[relation.targetAssetId]
    const activeColor = relation.color ?? RELATION_CATEGORY_META[relation.category].defaultColor
    const routeType = getRelationRouteType(relation.routeType)

    const handleAddRelProp = (): void => {
      const existing = new Set(relation.properties.map((item) => item.key))
      let index = relation.properties.length + 1
      let key = `参数${index}`
      while (existing.has(key)) {
        index += 1
        key = `参数${index}`
      }
      updateRelation(relation.id, {
        properties: [...relation.properties, { key, value: '' }]
      })
      showToast('已新增连线参数')
    }

    const handleSaveEdgeTemplate = async (): Promise<void> => {
      const template: EdgeTemplate = {
        id: nanoid(),
        name: relation.shortLabel.trim() || RELATION_CATEGORY_META[relation.category].label,
        category: relation.category,
        shortLabelPattern: relation.shortLabel.trim() || '调用',
        defaultProperties: relation.properties.map((item) => ({ ...item })),
        lineStyle: relation.lineStyle,
        color: activeColor
      }
      try {
        const saved = await saveEdgeTemplate(template)
        showToast(`已保存连线预设「${saved.name}」`)
      } catch (err) {
        showToast(err instanceof Error ? err.message : '保存连线预设失败')
      }
    }

    return (
      <aside
        aria-label="连线属性面板"
        className="inspector flex w-80 shrink-0 flex-col border-l border-line bg-panel"
      >
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
          <div className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: activeColor }} />
            <h2 className="text-sm font-semibold">连线属性</h2>
          </div>
          <button
            type="button"
            aria-label="收起属性"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={clearSelection}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-auto p-4 text-xs">
          <div className="rounded-lg border border-line bg-workspace/60 px-3 py-2 text-[11px] text-muted">
            <span className="font-medium text-ink">{srcAsset?.name ?? '未知源'}</span>
            <span className="mx-1.5">{relation.direction === 'bidirectional' ? '↔' : '→'}</span>
            <span className="font-medium text-ink">{dstAsset?.name ?? '未知目标'}</span>
          </div>

          <section className="space-y-3">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-muted">摘要标签（画布显示）</span>
              <input
                type="text"
                value={relation.shortLabel}
                onChange={(e) => updateRelation(relation.id, { shortLabel: e.target.value })}
                placeholder="例如：HTTPS :443"
                className="h-8 rounded-md border border-line bg-panel px-2.5 font-mono text-xs"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-medium text-muted">关系类型</span>
                <Select
                  ariaLabel="关系类型"
                  value={relation.category}
                  onChange={(val) => {
                    const nextCat = val as RelationCategory
                    const meta = RELATION_CATEGORY_META[nextCat]
                    updateRelation(relation.id, {
                      category: nextCat,
                      lineStyle: meta.defaultLineStyle,
                      color: meta.defaultColor
                    })
                  }}
                  options={RELATION_CATEGORIES.map((meta) => ({
                    value: meta.category,
                    label: meta.label
                  }))}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-medium text-muted">通信方向</span>
                <Select
                  ariaLabel="通信方向"
                  value={relation.direction}
                  onChange={(val) =>
                    updateRelation(relation.id, {
                      direction: val as RelationEntity['direction']
                    })
                  }
                  options={[
                    { value: 'unidirectional', label: '单向 →' },
                    { value: 'bidirectional', label: '双向 ↔' }
                  ]}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-medium text-muted">线型</span>
                <Select
                  ariaLabel="线型"
                  value={relation.lineStyle}
                  onChange={(val) =>
                    updateRelation(relation.id, {
                      lineStyle: val as RelationEntity['lineStyle']
                    })
                  }
                  options={[
                    { value: 'solid', label: '实线' },
                    { value: 'dashed', label: '虚线' },
                    { value: 'dotted', label: '点线' }
                  ]}
                />
              </label>

              <div className="flex flex-col gap-1">
                <span className="font-medium text-muted">连线颜色</span>
                <div className="flex h-8 items-center gap-1.5">
                  {EDGE_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      title={preset.label}
                      style={{ backgroundColor: preset.value }}
                      className={`size-5 rounded-full transition-transform ${
                        activeColor === preset.value
                          ? 'scale-110 ring-2 ring-accent ring-offset-1'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                      onClick={() => updateRelation(relation.id, { color: preset.value })}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 items-end gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-medium text-muted">路由样式</span>
                <Select
                  ariaLabel="路由样式"
                  value={routeType}
                  onChange={(val) =>
                    updateRelation(relation.id, {
                      routeType: val as RelationEntity['routeType']
                    })
                  }
                  options={[
                    { value: 'smoothstep', label: '圆角折线' },
                    { value: 'orthogonal', label: '直角正交' },
                    { value: 'straight', label: '直线' },
                    { value: 'bezier-curve', label: '贝塞尔曲线' }
                  ]}
                />
              </label>

              {routeType !== 'straight' &&
                relation.controlOffset &&
                (routeType === 'bezier-curve' ||
                  Math.abs(relation.controlOffset.x) > 1 ||
                  Math.abs(relation.controlOffset.y) > 1) && (
                  <button
                    type="button"
                    className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-line bg-workspace px-2.5 text-xs font-medium text-muted hover:border-accent hover:text-ink"
                    onClick={() => updateRelation(relation.id, { controlOffset: undefined })}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    重置拐点
                  </button>
                )}
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-medium text-muted">业务说明</span>
              <textarea
                rows={2}
                value={relation.businessSummary ?? ''}
                onChange={(e) => updateRelation(relation.id, { businessSummary: e.target.value })}
                placeholder="说明该链路承载的业务流转..."
                className="resize-none rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs leading-5"
              />
            </label>
          </section>

          <section className="space-y-2 border-t border-line pt-4">
            <div className="flex items-center justify-between">
              <span className="font-medium text-muted">连线明细属性（端口 / 协议 / 带宽）</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-accent hover:bg-accent-soft"
                onClick={handleAddRelProp}
              >
                <Plus size={12} aria-hidden="true" />
                添加字段
              </button>
            </div>

            {relation.properties.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-muted">
                暂无参数，可添加协议、目标端口、QPS、鉴权策略等
              </p>
            ) : (
              <div className="space-y-1.5">
                {relation.properties.map((prop, index) => (
                  <div key={index} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={prop.key}
                      onChange={(e) => {
                        const nextProps = relation.properties.map((item, idx) =>
                          idx === index ? { ...item, key: e.target.value } : item
                        )
                        updateRelation(relation.id, { properties: nextProps })
                      }}
                      placeholder="字段"
                      className="h-7 w-24 shrink-0 rounded border border-line bg-panel px-2 text-xs"
                    />
                    <input
                      type="text"
                      value={prop.value}
                      onChange={(e) => {
                        const nextProps = relation.properties.map((item, idx) =>
                          idx === index ? { ...item, value: e.target.value } : item
                        )
                        updateRelation(relation.id, { properties: nextProps })
                      }}
                      placeholder="值"
                      className="h-7 min-w-0 flex-1 rounded border border-line bg-panel px-2 font-mono text-xs"
                    />
                    <button
                      type="button"
                      title={
                        prop.sensitive
                          ? '已标记为敏感字段（AI 规划前自动脱敏）'
                          : '标记为敏感字段（AI 规划前自动脱敏）'
                      }
                      aria-label={prop.sensitive ? '取消敏感标记' : '标记敏感字段'}
                      className={`grid size-7 shrink-0 place-items-center rounded border ${
                        prop.sensitive
                          ? 'border-amber-300 bg-amber-50 text-amber-600'
                          : 'border-transparent text-muted hover:bg-workspace hover:text-ink'
                      }`}
                      onClick={() => {
                        const nextSensitive = !prop.sensitive
                        const nextProps = relation.properties.map((item, idx) =>
                          idx === index ? { ...item, sensitive: nextSensitive } : item
                        )
                        updateRelation(relation.id, { properties: nextProps })
                        showToast(
                          nextSensitive ? '已标记为敏感字段（AI 规划自动脱敏）' : '已取消敏感标记'
                        )
                      }}
                    >
                      {prop.sensitive ? (
                        <Lock size={12} aria-hidden="true" />
                      ) : (
                        <LockOpen size={12} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="删除参数"
                      className="grid size-7 shrink-0 place-items-center rounded text-muted hover:bg-workspace hover:text-rose-600"
                      onClick={() => {
                        const nextProps = relation.properties.filter((_, idx) => idx !== index)
                        updateRelation(relation.id, { properties: nextProps })
                        showToast('已删除连线参数')
                      }}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
          <details className="space-y-2 border-t border-line pt-3">
            <summary className="cursor-pointer font-medium text-muted">演示配置</summary>
            <Select
              ariaLabel="架构层级"
              className="w-full"
              value={relation.tier ?? 'core'}
              options={[
                { value: 'core', label: '核心链路' },
                { value: 'ha_addon', label: '高可用增补链路' }
              ]}
              onChange={(value) =>
                updateRelation(relation.id, { tier: value as typeof relation.tier })
              }
            />
            <Select
              ariaLabel="光流类型"
              className="w-full"
              value={relation.flowKind ?? ''}
              options={[
                { value: '', label: '默认光流' },
                { value: 'read', label: '读取' },
                { value: 'write', label: '写入' },
                { value: 'async', label: '异步' },
                { value: 'replication', label: '复制' },
                { value: 'failover', label: '故障切换' },
                { value: 'security', label: '安全防护' }
              ]}
              onChange={(value) =>
                updateRelation(relation.id, {
                  flowKind: (value || undefined) as typeof relation.flowKind
                })
              }
            />
          </details>
        </div>

        <footer className="grid shrink-0 grid-cols-2 gap-2 border-t border-line bg-workspace/50 p-3.5 text-xs">
          <button
            type="button"
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-line bg-panel px-2.5 font-medium hover:border-accent hover:text-accent"
            onClick={() => void handleSaveEdgeTemplate()}
          >
            <BookmarkPlus size={13} aria-hidden="true" />
            存为连线模板
          </button>
          <button
            type="button"
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-line bg-panel px-2.5 font-medium text-rose-600 hover:border-rose-300 hover:bg-rose-50"
            onClick={() => {
              if (!deleteViewEdges([selectedViewEdgeId])) return
              clearSelection()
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
            }}
          >
            <Trash2 size={13} aria-hidden="true" />
            删除连线
          </button>
        </footer>
      </aside>
    )
  }

  if (!selectedAssetId || !asset) return null

  const layerMeta = ARCH_LAYER_META[asset.layer]
  const hostAsset = asset.deployedOnAssetId ? project.assets[asset.deployedOnAssetId] : undefined
  const isTracing = traceAnchorAssetId === asset.id

  const toggleVisibleKey = (rawKey: string): void => {
    const key = rawKey.trim()
    if (!key) return
    if (asset.visibleKeys.includes(key)) {
      updateAsset(
        asset.id,
        { visibleKeys: asset.visibleKeys.filter((item) => item !== key) },
        { recordHistory: false }
      )
      return
    }
    if (asset.visibleKeys.length >= 3) {
      showToast('卡片最多外显 3 个字段')
      return
    }
    updateAsset(asset.id, { visibleKeys: [...asset.visibleKeys, key] }, { recordHistory: false })
  }

  const handleAddProperty = (): void => {
    const existing = new Set(asset.properties.map((item) => item.key))
    let index = asset.properties.length + 1
    let key = `属性${index}`
    while (existing.has(key)) {
      index += 1
      key = `属性${index}`
    }
    updateAsset(asset.id, {
      properties: [...asset.properties, { key, value: '' }]
    })
    showToast('已新增属性字段')
  }

  const handlePropertyKeyChange = (propIndex: number, nextKey: string): void => {
    const prevKey = asset.properties[propIndex]?.key
    const nextProperties = asset.properties.map((item, idx) =>
      idx === propIndex ? { ...item, key: nextKey } : item
    )
    const nextVisible =
      prevKey && asset.visibleKeys.includes(prevKey)
        ? asset.visibleKeys.map((item) => (item === prevKey ? nextKey : item))
        : asset.visibleKeys
    updateAsset(asset.id, { properties: nextProperties, visibleKeys: nextVisible })
  }

  const handlePropertyValueChange = (propIndex: number, nextValue: string): void => {
    const nextProperties = asset.properties.map((item, idx) =>
      idx === propIndex ? { ...item, value: nextValue } : item
    )
    updateAsset(asset.id, { properties: nextProperties })
  }

  const handleTogglePropertySensitive = (propIndex: number): void => {
    const nextSensitive = !asset.properties[propIndex]?.sensitive
    const nextProperties = asset.properties.map((item, idx) =>
      idx === propIndex ? { ...item, sensitive: nextSensitive } : item
    )
    updateAsset(asset.id, { properties: nextProperties }, { recordHistory: false })
    showToast(nextSensitive ? '已标记为敏感字段（AI 规划自动脱敏）' : '已取消敏感标记')
  }

  const handleDeleteProperty = (propIndex: number): void => {
    const targetKey = asset.properties[propIndex]?.key
    const nextProperties = asset.properties.filter((_, idx) => idx !== propIndex)
    const nextVisible = targetKey
      ? asset.visibleKeys.filter((item) => item !== targetKey)
      : asset.visibleKeys
    updateAsset(asset.id, { properties: nextProperties, visibleKeys: nextVisible })
    showToast('已删除属性字段')
  }

  const handleEnterOrCreateChild = (): void => {
    const hadChild = Boolean(asset.childCanvasId)
    setCanvasViewport(activeCanvasId, getViewport())
    const childId = ensureChildCanvas(asset.id)
    enterSubCanvas(childId)
    if (!hadChild) {
      showToast(`已创建「${asset.name}」内部详情图`)
    }
  }

  return (
    <aside
      aria-label="属性面板"
      className="inspector flex w-80 shrink-0 flex-col border-l border-line bg-panel"
    >
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
        <div className="flex items-center gap-2">
          <span className={`size-2 rounded-full ${layerMeta.dotClass}`} />
          <h2 className="text-sm font-semibold">资源属性</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="一键溯源上下游与部署关系"
            className={`inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium ${
              isTracing ? 'bg-accent text-white' : 'text-muted hover:bg-workspace hover:text-accent'
            }`}
            onClick={() => toggleTrace(asset.id)}
          >
            <GitBranch size={13} aria-hidden="true" />
            {isTracing ? '溯源中' : '溯源'}
          </button>

          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              title="模板与来源操作"
              aria-label="更多模板操作"
              aria-expanded={moreMenuOpen}
              className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
            >
              <MoreHorizontal size={15} aria-hidden="true" />
            </button>

            {moreMenuOpen && (
              <div className="absolute right-0 top-8 z-40 w-44 rounded-lg border border-line bg-panel py-1 text-xs shadow-xl">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-ink hover:bg-workspace"
                  onClick={() => {
                    setMoreMenuOpen(false)
                    openTemplateModal({
                      sourceAssetId: asset.id,
                      initial: {
                        name: asset.name,
                        layer: asset.layer,
                        summary: asset.summary,
                        defaultProperties: asset.properties,
                        defaultVisibleKeys: asset.visibleKeys,
                        model3dPreset: asset.model3dPreset,
                        isContainerByDefault: asset.isContainer
                      }
                    })
                  }}
                >
                  <BookmarkPlus size={13} className="text-muted" aria-hidden="true" />
                  另存为新模板
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-ink hover:bg-workspace"
                  onClick={() => {
                    setMoreMenuOpen(false)
                    openLinkTemplateModal(asset.id)
                  }}
                >
                  <Link2 size={13} className="text-muted" aria-hidden="true" />
                  关联已有模板
                </button>
                {asset.provenance && (
                  <>
                    <div className="my-1 border-t border-line" />
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-muted hover:bg-workspace hover:text-ink"
                      onClick={() => {
                        setMoreMenuOpen(false)
                        updateAsset(asset.id, { provenance: undefined })
                        showToast('已解除模板来源关联')
                      }}
                    >
                      <Unlink size={13} aria-hidden="true" />
                      解除模板来源
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label="收起属性"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={clearSelection}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-auto p-4 text-xs">
        <section className="space-y-3">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-muted">资源名称</span>
            <input
              type="text"
              value={asset.name}
              onChange={(e) => updateAsset(asset.id, { name: e.target.value })}
              className="h-8 rounded-md border border-line bg-panel px-2.5 text-sm font-medium"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-muted">所属层级</span>
              <Select
                ariaLabel="所属层级"
                value={asset.layer}
                onChange={(val) => {
                  const nextLayer = val as ArchLayer
                  const isUsingDefaultModel =
                    asset.model3dPreset === ARCH_LAYER_META[asset.layer].defaultModel3d
                  updateAsset(asset.id, {
                    layer: nextLayer,
                    model3dPreset: isUsingDefaultModel
                      ? ARCH_LAYER_META[nextLayer].defaultModel3d
                      : asset.model3dPreset
                  })
                }}
                options={ARCH_LAYERS.map((meta) => ({
                  value: meta.layer,
                  label: meta.label
                }))}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-medium text-muted">3D 模型形态</span>
              <Select
                ariaLabel="3D 模型形态"
                value={asset.model3dPreset}
                onChange={(val) => updateAsset(asset.id, { model3dPreset: val as Model3DPreset })}
                options={MODEL_3D_PRESET_OPTIONS}
              />
            </label>
          </div>

          <div className="rounded-lg border border-line bg-workspace/40 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-medium text-ink">自定义 .glb 3D 模型</div>
                <div className="truncate text-[11px] text-muted">
                  {asset.customGlbName
                    ? `已绑定：${asset.customGlbName}`
                    : '未上传，当前使用内置程序化模型'}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <input
                  ref={glbInputRef}
                  type="file"
                  accept=".glb"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (!file) return
                    if (file.size > 8 * 1024 * 1024) {
                      showToast('自定义 .glb 模型体积需小于 8 MB')
                      return
                    }
                    const reader = new FileReader()
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        updateAsset(asset.id, {
                          customGlbBase64: reader.result,
                          customGlbName: file.name
                        })
                        showToast(`已绑定 3D 模型「${file.name}」`)
                      }
                    }
                    reader.readAsDataURL(file)
                  }}
                />
                <button
                  type="button"
                  className="inline-flex h-7 items-center gap-1 rounded border border-line bg-panel px-2 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
                  onClick={() => glbInputRef.current?.click()}
                >
                  <Upload size={11} aria-hidden="true" />
                  上传
                </button>
                {asset.customGlbBase64 && (
                  <button
                    type="button"
                    title="恢复内置模型"
                    className="inline-flex h-7 items-center rounded border border-line bg-panel px-2 text-[11px] text-muted hover:text-rose-600"
                    onClick={() => {
                      updateAsset(asset.id, {
                        customGlbBase64: undefined,
                        customGlbName: undefined
                      })
                      showToast('已恢复内置 3D 模型')
                    }}
                  >
                    清除
                  </button>
                )}
              </div>
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-muted">简要作用</span>
            <textarea
              rows={2}
              value={asset.summary}
              onChange={(e) => updateAsset(asset.id, { summary: e.target.value })}
              placeholder="简述该资源在架构中的职责..."
              className="resize-none rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs leading-5"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-muted">业务说明</span>
            <textarea
              rows={2}
              value={asset.businessSummary ?? ''}
              onChange={(e) => updateAsset(asset.id, { businessSummary: e.target.value })}
              placeholder="说明该资源的业务价值或保障作用..."
              className="resize-none rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs leading-5"
            />
          </label>

          <div className="space-y-2 rounded-lg border border-line bg-workspace/40 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-muted">环境 / 自定义标签着色</span>
              {(asset.tagLabel || asset.tagColor) && (
                <button
                  type="button"
                  className="text-[11px] text-muted hover:text-ink"
                  onClick={() =>
                    updateAsset(asset.id, { tagLabel: undefined, tagColor: undefined })
                  }
                >
                  清除
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {ASSET_TAG_LABEL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    updateAsset(asset.id, {
                      tagLabel: asset.tagLabel === preset ? undefined : preset
                    })
                  }
                  className={`rounded border px-2 py-0.5 text-[11px] ${
                    asset.tagLabel === preset
                      ? 'border-accent bg-accent-soft font-medium text-accent'
                      : 'border-line bg-panel text-muted hover:text-ink'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={asset.tagLabel ?? ''}
                onChange={(e) => updateAsset(asset.id, { tagLabel: e.target.value || undefined })}
                placeholder="自定义标签文字..."
                className="h-7 min-w-0 flex-1 rounded border border-line bg-panel px-2 text-xs"
              />
              <div className="flex items-center gap-1">
                {ASSET_TAG_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    title={preset.label}
                    style={{ backgroundColor: preset.value }}
                    className={`size-4 rounded-full transition-transform ${
                      asset.tagColor === preset.value
                        ? 'scale-115 ring-2 ring-accent ring-offset-1'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                    onClick={() =>
                      updateAsset(asset.id, {
                        tagColor: asset.tagColor === preset.value ? undefined : preset.value
                      })
                    }
                  />
                ))}
              </div>
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-line bg-workspace/50 px-3 py-2">
            <span className="font-medium text-ink">作为容器节点（可承载内部模块）</span>
            <input
              type="checkbox"
              checked={Boolean(asset.isContainer)}
              onChange={(e) => {
                toggleAssetContainer(asset.id, e.target.checked)
                showToast(e.target.checked ? '已设为容器节点' : '已取消容器节点模式')
              }}
              className="size-4 accent-blue-600"
            />
          </label>
        </section>

        <section className="space-y-2 border-t border-line pt-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-medium text-muted">动态属性</span>
              <span className="rounded bg-workspace px-1.5 py-0.5 text-[11px] text-muted">
                外显 {asset.visibleKeys.length}/3
              </span>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-accent hover:bg-accent-soft"
              onClick={handleAddProperty}
            >
              <Plus size={12} aria-hidden="true" />
              添加字段
            </button>
          </div>

          {asset.properties.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-muted">
              暂无属性，点击「添加字段」录入规格、IP、端口等信息
            </p>
          ) : (
            <div className="space-y-1.5">
              {asset.properties.map((prop, index) => {
                const pinned = asset.visibleKeys.includes(prop.key)
                return (
                  <div key={index} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      title={pinned ? '取消卡片外显' : '外显到画布卡片（最多 3 个）'}
                      className={`grid size-7 shrink-0 place-items-center rounded border ${
                        pinned
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-line text-muted hover:text-ink'
                      }`}
                      onClick={() => toggleVisibleKey(prop.key)}
                    >
                      <Pin size={12} aria-hidden="true" />
                    </button>
                    <input
                      type="text"
                      value={prop.key}
                      onChange={(e) => handlePropertyKeyChange(index, e.target.value)}
                      placeholder="列名"
                      className="h-7 w-24 shrink-0 rounded border border-line bg-panel px-2 text-xs"
                    />
                    <input
                      type="text"
                      value={prop.value}
                      onChange={(e) => handlePropertyValueChange(index, e.target.value)}
                      placeholder="属性值"
                      className="h-7 min-w-0 flex-1 rounded border border-line bg-panel px-2 font-mono text-xs"
                    />
                    <button
                      type="button"
                      title={
                        prop.sensitive
                          ? '已标记为敏感字段（AI 规划前自动脱敏）'
                          : '标记为敏感字段（AI 规划前自动脱敏）'
                      }
                      aria-label={prop.sensitive ? '取消敏感标记' : '标记敏感字段'}
                      className={`grid size-7 shrink-0 place-items-center rounded border ${
                        prop.sensitive
                          ? 'border-amber-300 bg-amber-50 text-amber-600'
                          : 'border-transparent text-muted hover:bg-workspace hover:text-ink'
                      }`}
                      onClick={() => handleTogglePropertySensitive(index)}
                    >
                      {prop.sensitive ? (
                        <Lock size={12} aria-hidden="true" />
                      ) : (
                        <LockOpen size={12} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="删除属性"
                      className="grid size-7 shrink-0 place-items-center rounded text-muted hover:bg-workspace hover:text-rose-600"
                      onClick={() => handleDeleteProperty(index)}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="space-y-2.5 border-t border-line pt-4">
          <div className="font-medium text-muted">关联与分布</div>

          {hostAsset && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-line bg-workspace/60 px-2.5 py-1.5">
              <span className="text-muted">部署宿主机</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
                onClick={() => jumpToAsset(hostAsset.id)}
              >
                <Server size={12} aria-hidden="true" />
                {hostAsset.name}
              </button>
            </div>
          )}

          {hostedModules.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] text-muted">承载模块（{hostedModules.length}）</div>
              <div className="flex flex-wrap gap-1">
                {hostedModules.map((mod) => (
                  <button
                    key={mod.id}
                    type="button"
                    className="rounded border border-line bg-workspace px-2 py-0.5 text-[11px] text-ink hover:border-accent hover:text-accent"
                    onClick={() => jumpToAsset(mod.id)}
                  >
                    {mod.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <div className="text-[11px] text-muted">出现画布（{appearingCanvases.length}）</div>
            {appearingCanvases.length === 0 ? (
              <p className="text-[11px] text-muted">暂未放置到画布</p>
            ) : (
              <div className="flex flex-wrap gap-1">
                {appearingCanvases.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                      c.id === activeCanvasId
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-workspace text-ink hover:border-accent'
                    }`}
                    onClick={() => jumpToAsset(asset.id, c.id)}
                  >
                    <MapPin size={10} aria-hidden="true" />
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
        <details className="space-y-2 border-t border-line pt-3">
          <summary className="cursor-pointer font-medium text-muted">演示配置</summary>
          <label className="flex flex-col gap-1 text-muted">
            业务名称
            <input
              className="h-8 rounded-md border border-line bg-panel px-2 text-ink"
              value={asset.businessRole ?? ''}
              onChange={(event) =>
                updateAsset(asset.id, { businessRole: event.target.value || undefined })
              }
            />
          </label>
          <label className="flex flex-col gap-1 text-muted">
            兜底承诺
            <input
              className="h-8 rounded-md border border-line bg-panel px-2 text-ink"
              value={asset.resiliencePromise ?? ''}
              onChange={(event) =>
                updateAsset(asset.id, { resiliencePromise: event.target.value || undefined })
              }
            />
          </label>
          <Select
            ariaLabel="架构层级"
            className="w-full"
            value={asset.tier ?? 'core'}
            options={[
              { value: 'core', label: '核心节点' },
              { value: 'ha_addon', label: '高可用增补节点' }
            ]}
            onChange={(value) => updateAsset(asset.id, { tier: value as typeof asset.tier })}
          />
        </details>
      </div>

      <footer className="shrink-0 space-y-2 border-t border-line bg-workspace/50 p-3.5 text-xs">
        {asset.provenance && (
          <div className="truncate text-[11px] text-muted" title={asset.provenance.templateName}>
            来源：{asset.provenance.templateName}
          </div>
        )}

        <button
          type="button"
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-line bg-panel px-2.5 font-medium hover:border-accent hover:text-accent"
          onClick={handleEnterOrCreateChild}
        >
          <CornerDownRight size={13} aria-hidden="true" />
          {asset.childCanvasId ? '进入内部详情图' : '创建内部详情图'}
        </button>
      </footer>
    </aside>
  )
}
