import { Play, Plus, Trash2, X } from 'lucide-react'
import { nanoid } from 'nanoid'
import { useState } from 'react'
import type { ArchProjectFile, DrillOutcome, ResilienceDrill } from '../../../../shared/schema'
import { useProjectStore } from '../../store/projectStore'
import { Select } from '../ui/Select'
import { OUTCOME_FIELDS, VARIANT_LABELS } from './useResiliencePresentation'

const inputClass = 'h-8 w-full rounded-md border border-line bg-panel px-2 text-xs text-ink'
const kinds = [
  { value: 'node_outage', label: '节点故障' },
  { value: 'traffic_spike', label: '流量突增' },
  { value: 'attack_mitigation', label: '攻击拦截' }
]
const emptyOutcome: DrillOutcome = { rtoLabel: '', businessImpact: '', dataLoss: '', summary: '' }

function Field({
  label,
  value,
  onChange
}: {
  label: string
  value: string
  onChange: (value: string) => void
}): React.JSX.Element {
  return (
    <label className="block space-y-1">
      <span className="text-muted">{label}</span>
      <input
        className={inputClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

function TopologyPicker({
  label,
  selected = [],
  options,
  onChange
}: {
  label: string
  selected?: string[]
  options: Array<{ id: string; label: string }>
  onChange: (ids: string[]) => void
}): React.JSX.Element {
  return (
    <details className="rounded-md border border-line bg-workspace/70 p-2">
      <summary className="cursor-pointer text-ink">
        {label} ({selected.length})
      </summary>
      <div className="mt-1 max-h-32 space-y-1 overflow-y-auto">
        {options.map((item) => (
          <label key={item.id} className="flex items-center gap-2">
            <input
              type="checkbox"
              className="accent-accent"
              checked={selected.includes(item.id)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...selected, item.id]
                    : selected.filter((id) => id !== item.id)
                )
              }
            />
            <span className="break-all text-ink">{item.label}</span>
          </label>
        ))}
        {!options.length && <p className="text-muted">暂无选项</p>}
      </div>
    </details>
  )
}

export function ResilienceEditor({
  project,
  onClose,
  onPreview
}: {
  project: ArchProjectFile
  onClose: () => void
  onPreview: (drill: ResilienceDrill) => void
}): React.JSX.Element {
  const updateConfig = useProjectStore((state) => state.updateResilienceConfig)
  const [tab, setTab] = useState<'metrics' | 'drills'>('metrics')
  const [chosenDrill, setChosenDrill] = useState<string>()
  const overview = project.executiveOverview ?? { slaMetrics: [] }
  const drills = project.drills ?? []
  const drill = drills.find((item) => item.id === chosenDrill) ?? drills[0]
  const assets = Object.values(project.assets).map((asset) => ({ id: asset.id, label: asset.name }))
  const relations = Object.values(project.relations).map((edge) => ({
    id: edge.id,
    label: `${project.assets[edge.sourceAssetId]?.name ?? '—'} → ${project.assets[edge.targetAssetId]?.name ?? '—'} · ${edge.shortLabel}`
  }))
  const updateDrill = (patch: Partial<ResilienceDrill>): void => {
    if (drill)
      updateConfig({
        drills: drills.map((item) => (item.id === drill.id ? { ...item, ...patch } : item))
      })
  }

  return (
    <div
      role="dialog"
      aria-label="演示配置"
      className="pointer-events-auto flex max-h-full flex-col presentation-card text-xs shadow-lg"
    >
      <header className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
        <h3 className="font-semibold text-ink">演示配置</h3>
        <button
          type="button"
          aria-label="关闭配置"
          className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </header>
      <div role="tablist" aria-label="演示配置" className="flex gap-1 border-b border-line p-2">
        {(['metrics', 'drills'] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            className="presentation-action"
            onClick={() => setTab(item)}
          >
            {item === 'metrics' ? '指标卡' : '情景演练'}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
        {tab === 'metrics' ? (
          <>
            <Field
              label="指标标题"
              value={overview.headline ?? ''}
              onChange={(headline) =>
                updateConfig({
                  executiveOverview: { ...overview, headline: headline || undefined }
                })
              }
            />
            {overview.slaMetrics.map((metric) => {
              const updateMetric = (patch: Partial<typeof metric>): void =>
                updateConfig({
                  executiveOverview: {
                    ...overview,
                    slaMetrics: overview.slaMetrics.map((item) =>
                      item.id === metric.id ? { ...item, ...patch } : item
                    )
                  }
                })
              return (
                <div key={metric.id} className="space-y-2 rounded-lg border border-line p-2">
                  <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-1.5">
                    <Field
                      label="指标名称"
                      value={metric.label}
                      onChange={(label) => updateMetric({ label })}
                    />
                    <Field
                      label="指标值"
                      value={metric.value}
                      onChange={(value) => updateMetric({ value })}
                    />
                    <button
                      type="button"
                      className="presentation-action"
                      aria-label="删除指标"
                      onClick={() =>
                        updateConfig({
                          executiveOverview: {
                            ...overview,
                            slaMetrics: overview.slaMetrics.filter((item) => item.id !== metric.id)
                          }
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <TopologyPicker
                    label="聚焦节点"
                    selected={metric.linkedAssetIds}
                    options={assets}
                    onChange={(linkedAssetIds) => updateMetric({ linkedAssetIds })}
                  />
                </div>
              )
            })}
            <button
              type="button"
              className="presentation-action"
              onClick={() =>
                updateConfig({
                  executiveOverview: {
                    ...overview,
                    slaMetrics: [...overview.slaMetrics, { id: nanoid(), label: '', value: '' }]
                  }
                })
              }
            >
              <Plus size={14} /> 添加指标
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {drill && (
                <Select
                  value={drill.id}
                  size="sm"
                  ariaLabel="情景演练"
                  options={drills.map((item) => ({
                    value: item.id,
                    label: item.name || '未命名演练'
                  }))}
                  onChange={setChosenDrill}
                />
              )}
              <button
                type="button"
                className="presentation-action"
                onClick={() => {
                  const item: ResilienceDrill = {
                    id: nanoid(),
                    name: '新建演练',
                    kind: 'node_outage',
                    targetAssetIds: [],
                    basicOutcome: { ...emptyOutcome },
                    haOutcome: { ...emptyOutcome }
                  }
                  updateConfig({ drills: [...drills, item] })
                  setChosenDrill(item.id)
                }}
              >
                <Plus size={14} /> 添加演练
              </button>
            </div>
            {drill && (
              <>
                <Field
                  label="演练名称"
                  value={drill.name}
                  onChange={(name) => updateDrill({ name })}
                />
                <Select
                  value={drill.kind}
                  options={kinds}
                  ariaLabel="情景类型"
                  onChange={(kind) => updateDrill({ kind: kind as ResilienceDrill['kind'] })}
                />
                <TopologyPicker
                  label="冲击节点"
                  selected={drill.targetAssetIds}
                  options={assets}
                  onChange={(targetAssetIds) => updateDrill({ targetAssetIds })}
                />
                <TopologyPicker
                  label="兜底节点"
                  selected={drill.failoverAssetIds}
                  options={assets}
                  onChange={(failoverAssetIds) => updateDrill({ failoverAssetIds })}
                />
                <TopologyPicker
                  label="中断链路"
                  selected={drill.brokenRelationIds}
                  options={relations}
                  onChange={(brokenRelationIds) => updateDrill({ brokenRelationIds })}
                />
                <TopologyPicker
                  label="绕行链路"
                  selected={drill.rerouteRelationIds}
                  options={relations}
                  onChange={(rerouteRelationIds) => updateDrill({ rerouteRelationIds })}
                />
                {(['basic', 'ha'] as const).map((variant) => {
                  const outcomeKey = variant === 'basic' ? 'basicOutcome' : 'haOutcome'
                  return (
                    <fieldset
                      key={variant}
                      className="space-y-1.5 rounded-lg border border-line p-2"
                    >
                      <legend className="px-1 font-medium text-ink">
                        {VARIANT_LABELS[variant]}
                      </legend>
                      {(Object.keys(OUTCOME_FIELDS) as Array<keyof DrillOutcome>).map((key) => (
                        <Field
                          key={key}
                          label={OUTCOME_FIELDS[key]}
                          value={drill[outcomeKey][key]}
                          onChange={(value) =>
                            updateDrill({ [outcomeKey]: { ...drill[outcomeKey], [key]: value } })
                          }
                        />
                      ))}
                    </fieldset>
                  )
                })}
                <div className="flex flex-wrap justify-between gap-1">
                  <button type="button" className="presentation-action" onClick={() => onPreview(drill)}>
                    <Play size={14} /> 试播
                  </button>
                  <button
                    type="button"
                    className="presentation-action"
                    onClick={() =>
                      updateConfig({ drills: drills.filter((item) => item.id !== drill.id) })
                    }
                  >
                    <Trash2 size={14} /> 删除演练
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
