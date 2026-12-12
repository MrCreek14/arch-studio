import { ChevronDown, ChevronRight, CornerDownRight, GitBranch, Server, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ArchProjectFile } from '../../../../shared/schema'
import { ARCH_LAYER_META, RELATION_CATEGORY_META } from '../../lib/archMeta'
import { GlossaryText } from './GlossaryText'

interface ReadonlyDetailCardProps {
  project: ArchProjectFile
  selectedAssetId: string | null
  selectedRelationId: string | null
  traceAnchorAssetId: string | null
  highlightPropertyKeys?: string[]
  executiveMode?: boolean
  className?: string
  onClose: () => void
  onToggleTrace: (assetId: string) => void
  onDrillDown?: (assetId: string) => void
  onSelectAsset?: (assetId: string) => void
}

export function ReadonlyDetailCard({
  project,
  selectedAssetId,
  selectedRelationId,
  traceAnchorAssetId,
  highlightPropertyKeys,
  executiveMode = false,
  className,
  onClose,
  onToggleTrace,
  onDrillDown,
  onSelectAsset
}: ReadonlyDetailCardProps): React.JSX.Element | null {
  const [techExpandedFor, setTechExpandedFor] = useState<string | null>(null)
  const asset = selectedAssetId ? project.assets[selectedAssetId] : undefined
  const relation = selectedRelationId ? project.relations[selectedRelationId] : undefined
  const hasExecutiveData = Boolean(
    project.executiveOverview || asset?.businessRole || asset?.resiliencePromise
  )
  const detailKey = hasExecutiveData ? (relation?.id ?? asset?.id ?? null) : 'legacy'
  const techExpanded = detailKey === techExpandedFor

  const highlightSet = useMemo(
    () => new Set((highlightPropertyKeys ?? []).map((k) => k.trim()).filter(Boolean)),
    [highlightPropertyKeys]
  )

  const hostedModules = useMemo(() => {
    if (!asset) return []
    return Object.values(project.assets).filter((item) => item.deployedOnAssetId === asset.id)
  }, [asset, project.assets])

  if (relation) {
    const src = project.assets[relation.sourceAssetId]
    const dst = project.assets[relation.targetAssetId]
    const meta = RELATION_CATEGORY_META[relation.category]
    const color = relation.color ?? meta.defaultColor

    return (
      <aside
        aria-label="连线详情"
        className={`presentation-card inspector pointer-events-auto flex flex-col shadow-xl ${className ?? 'max-h-[calc(100%-8rem)] w-80'}`}
      >
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
            <h3 className="text-sm font-semibold text-ink">链路详情</h3>
          </div>
          <button
            type="button"
            aria-label="关闭详情"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4 text-xs">
          <div className="rounded-lg border border-line bg-workspace/70 px-3 py-2">
            <div className="font-medium text-ink">
              {src?.name ?? relation.sourceAssetId}{' '}
              <span className="mx-1 text-muted">
                {relation.direction === 'bidirectional' ? '↔' : '→'}
              </span>{' '}
              {dst?.name ?? relation.targetAssetId}
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-muted">
              <span>{meta.label}</span>
              {relation.shortLabel && (
                <span className="rounded bg-panel px-1.5 py-0.5 font-mono text-ink">
                  {relation.shortLabel}
                </span>
              )}
            </div>
          </div>

          {(relation.businessSummary || (executiveMode && relation.properties.length > 0)) && (
            <section className="space-y-1 rounded-lg border border-accent/25 bg-accent-soft/45 px-3 py-2">
              <div className="text-[11px] font-medium text-accent">业务流转说明</div>
              <p className="leading-5 text-ink">
                <GlossaryText
                  text={
                    relation.businessSummary ||
                    `支撑 ${src?.name ?? ''} 与 ${dst?.name ?? ''} 之间的核心业务协作。`
                  }
                  extraGlossary={project.glossary}
                />
              </p>
            </section>
          )}

          {relation.properties.length > 0 && (!executiveMode || techExpanded) && (
            <section className="space-y-1.5">
              <div className="font-medium text-muted">通信规格</div>
              <dl className="divide-y divide-line/60 rounded-lg border border-line bg-workspace/40">
                {relation.properties.map((prop, idx) => {
                  const highlighted = highlightSet.has(prop.key)
                  return (
                    <div
                      key={idx}
                      className={`flex items-baseline justify-between gap-3 px-3 py-1.5 ${
                        highlighted ? 'bg-accent-soft/75' : ''
                      }`}
                    >
                      <dt
                        className={`shrink-0 ${highlighted ? 'font-semibold text-accent' : 'text-muted'}`}
                      >
                        {prop.key}
                      </dt>
                      <dd className="min-w-0 break-all text-right font-mono text-ink">
                        {prop.value || '—'}
                      </dd>
                    </div>
                  )
                })}
              </dl>
            </section>
          )}

          {executiveMode && relation.properties.length > 0 && (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted hover:text-ink"
              onClick={() => setTechExpandedFor(techExpanded ? null : detailKey)}
            >
              {techExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              {techExpanded
                ? '收起底层通信规格'
                : `查看底层通信规格 (${relation.properties.length})`}
            </button>
          )}
        </div>
      </aside>
    )
  }

  if (!asset) return null

  const layerMeta = ARCH_LAYER_META[asset.layer]
  const LayerIcon = layerMeta.icon
  const hostAsset = asset.deployedOnAssetId ? project.assets[asset.deployedOnAssetId] : undefined
  const isTracing = traceAnchorAssetId === asset.id

  return (
    <aside
      aria-label="资源详情"
      className={`presentation-card inspector pointer-events-auto flex flex-col shadow-xl ${className ?? 'max-h-[calc(100%-8rem)] w-80'}`}
    >
      <header className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-workspace text-muted">
              <LayerIcon size={14} aria-hidden="true" />
            </span>
            <h3 className="truncate text-sm font-semibold text-ink">
              {(executiveMode && asset.businessRole) || asset.name}
            </h3>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className={`size-1.5 rounded-full ${layerMeta.dotClass}`} />
            <span className="text-[11px] text-muted">{layerMeta.label}</span>
          </div>
        </div>
        <button
          type="button"
          aria-label="关闭详情"
          className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="border-b border-line bg-workspace/40 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={`inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md border text-xs font-medium transition-colors ${
              isTracing
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-panel text-ink hover:border-accent hover:text-accent'
            }`}
            onClick={() => onToggleTrace(asset.id)}
          >
            <GitBranch size={13} aria-hidden="true" />
            {isTracing ? '退出溯源高亮' : '一键溯源高亮'}
          </button>

          {asset.childCanvasId && onDrillDown && (
            <button
              type="button"
              className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md border border-line bg-panel text-xs font-medium text-ink hover:border-accent hover:text-accent"
              onClick={() => onDrillDown(asset.id)}
            >
              <CornerDownRight size={13} aria-hidden="true" />
              进入内部详情图
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4 text-xs">
        {executiveMode && asset.resiliencePromise && (
          <p className="rounded-lg border border-line bg-workspace/70 px-3 py-2 text-sm text-ink">
            {asset.resiliencePromise}
          </p>
        )}

        {(asset.businessSummary || executiveMode) && (
          <section className="space-y-1 rounded-lg border border-accent/25 bg-accent-soft/45 px-3 py-2">
            <div className="text-[11px] font-medium text-accent">业务价值定位</div>
            <p className="leading-5 text-ink">
              <GlossaryText
                text={
                  asset.businessSummary ||
                  asset.summary ||
                  `承担「${layerMeta.label}」关键职责，保障系统整体稳定协同。`
                }
                extraGlossary={project.glossary}
              />
            </p>
          </section>
        )}

        {asset.summary && !(executiveMode && !asset.businessSummary) && (
          <section className="space-y-1">
            <div className="font-medium text-muted">简要作用</div>
            <p className="leading-5 text-ink">
              <GlossaryText text={asset.summary} extraGlossary={project.glossary} />
            </p>
          </section>
        )}

        {asset.properties.length > 0 && (!executiveMode || techExpanded) && (
          <section className="space-y-1.5">
            <div className="font-medium text-muted">核心配置</div>
            <dl className="divide-y divide-line/60 rounded-lg border border-line bg-workspace/40">
              {asset.properties.map((prop, idx) => {
                const highlighted = highlightSet.has(prop.key)
                return (
                  <div
                    key={idx}
                    className={`flex items-baseline justify-between gap-3 px-3 py-1.5 ${
                      highlighted ? 'bg-accent-soft/75' : ''
                    }`}
                  >
                    <dt
                      className={`flex shrink-0 items-center gap-1.5 ${
                        highlighted ? 'font-semibold text-accent' : 'text-muted'
                      }`}
                    >
                      <span>{prop.key}</span>
                      {highlighted && (
                        <span className="rounded bg-accent/15 px-1 py-0.2 text-[10px] font-medium text-accent">
                          重点
                        </span>
                      )}
                    </dt>
                    <dd className="min-w-0 break-all text-right font-mono text-ink">
                      {prop.value || '—'}
                    </dd>
                  </div>
                )
              })}
            </dl>
          </section>
        )}

        {executiveMode && asset.properties.length > 0 && (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted hover:text-ink"
            aria-expanded={techExpanded}
            onClick={() => setTechExpandedFor(techExpanded ? null : detailKey)}
          >
            {techExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {techExpanded ? '收起底层技术参数' : `展开底层技术参数 (${asset.properties.length})`}
          </button>
        )}

        {(hostAsset || hostedModules.length > 0) && (
          <section className="space-y-2 border-t border-line pt-3">
            <div className="font-medium text-muted">部署归属</div>
            {hostAsset && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-line bg-workspace/60 px-2.5 py-1.5">
                <span className="text-muted">宿主机</span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
                  onClick={() => onSelectAsset?.(hostAsset.id)}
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
                      onClick={() => onSelectAsset?.(mod.id)}
                    >
                      {mod.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </aside>
  )
}
