import { nanoid } from 'nanoid'
import { Pin, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import type { ArchLayer, DynamicProperty, ResourceTemplate } from '../../../../shared/schema'
import { ARCH_LAYERS, ARCH_LAYER_META } from '../../lib/archMeta'
import { useProjectStore } from '../../store/projectStore'
import { useTemplateStore } from '../../store/templateStore'
import { useUiStore, type TemplateModalState } from '../../store/uiStore'
import { Select } from '../ui/Select'

export function TemplateFormModal(): React.JSX.Element | null {
  const modalState = useUiStore((state) => state.templateModalState)
  const groups = useTemplateStore((state) => state.groups)

  if (!modalState?.open) return null

  const formKey = `${modalState.sourceAssetId ?? 'new'}:${modalState.initial?.id ?? 'blank'}`
  return (
    <TemplateFormDialog
      key={formKey}
      modalState={modalState}
      defaultGroupId={groups[0]?.id ?? ''}
    />
  )
}

function TemplateFormDialog({
  modalState,
  defaultGroupId
}: {
  modalState: TemplateModalState
  defaultGroupId: string
}): React.JSX.Element {
  const closeTemplateModal = useUiStore((state) => state.closeTemplateModal)
  const showToast = useUiStore((state) => state.showToast)

  const groups = useTemplateStore((state) => state.groups)
  const saveResource = useTemplateStore((state) => state.saveResource)
  const ensureDefaultGroup = useTemplateStore((state) => state.ensureDefaultGroup)
  const linkAssetToTemplate = useProjectStore((state) => state.linkAssetToTemplate)

  const initial = modalState.initial
  const [name, setName] = useState(initial?.name ?? '')
  const [groupId, setGroupId] = useState(initial?.groupId ?? defaultGroupId)
  const [layer, setLayer] = useState<ArchLayer>(initial?.layer ?? 'application')
  const [summary, setSummary] = useState(initial?.summary ?? '')
  const [properties, setProperties] = useState<DynamicProperty[]>(() =>
    (initial?.defaultProperties ?? []).map((item) => ({ ...item }))
  )
  const [visibleKeys, setVisibleKeys] = useState<string[]>(() =>
    (initial?.defaultVisibleKeys ?? []).slice(0, 3)
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const togglePin = (key: string): void => {
    const trimmed = key.trim()
    if (!trimmed) return
    if (visibleKeys.includes(trimmed)) {
      setVisibleKeys((prev) => prev.filter((item) => item !== trimmed))
      return
    }
    if (visibleKeys.length >= 3) {
      showToast('模板卡片最多默认外显 3 个字段')
      return
    }
    setVisibleKeys((prev) => [...prev, trimmed])
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('请输入模板名称')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const targetGroupId = groupId || (await ensureDefaultGroup())
      const now = new Date().toISOString()
      const cleanedProperties = properties
        .filter((item) => item.key.trim() !== '')
        .map((item) => ({ ...item, key: item.key.trim() }))
      const validKeys = new Set(cleanedProperties.map((item) => item.key))
      const cleanedVisibleKeys = visibleKeys.filter((item) => validKeys.has(item)).slice(0, 3)

      const template: ResourceTemplate = {
        id: initial?.id ?? nanoid(),
        groupId: targetGroupId,
        name: trimmedName,
        layer,
        summary: summary.trim(),
        defaultProperties: cleanedProperties,
        defaultVisibleKeys: cleanedVisibleKeys,
        model3dPreset: initial?.model3dPreset ?? ARCH_LAYER_META[layer].defaultModel3d,
        isContainerByDefault: initial?.isContainerByDefault,
        createdAt: initial?.createdAt ?? now,
        updatedAt: now
      }

      const saved = await saveResource(template)
      if (modalState.sourceAssetId) {
        linkAssetToTemplate(modalState.sourceAssetId, saved, 'provenance-only')
      }
      closeTemplateModal()
      showToast(
        modalState.sourceAssetId ? `已另存为模板「${saved.name}」` : `已保存模板「${saved.name}」`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存模板失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={modalState.sourceAssetId ? '另存为新模板' : '新建资源模板'}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/35 p-4"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-xl"
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">
            {modalState.sourceAssetId ? '另存为新模板' : '新建资源模板'}
          </h2>
          <button
            type="button"
            aria-label="关闭"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={closeTemplateModal}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="space-y-4 overflow-auto p-5 text-xs">
          {error && (
            <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-rose-600">
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-muted">模板名称</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：订单中心数据库"
                className="h-8 rounded-md border border-line bg-panel px-2.5 text-sm"
                autoFocus
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-medium text-muted">所属层级</span>
              <Select
                ariaLabel="所属层级"
                value={layer}
                onChange={(val) => setLayer(val as ArchLayer)}
                options={ARCH_LAYERS.map((meta) => ({
                  value: meta.layer,
                  label: meta.label
                }))}
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-muted">所属分组</span>
            <Select
              ariaLabel="所属分组"
              value={groupId}
              onChange={(val) => setGroupId(val)}
              options={
                groups.length === 0
                  ? [{ value: '', label: '自定义模板（自动创建）' }]
                  : groups.map((group) => ({ value: group.id, label: group.name }))
              }
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-muted">简要作用</span>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="一句话说明资源职责"
              className="h-8 rounded-md border border-line bg-panel px-2.5 text-sm"
            />
          </label>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-medium text-muted">
                默认属性（外显 {visibleKeys.length}/3）
              </span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-accent hover:bg-accent-soft"
                onClick={() =>
                  setProperties((prev) => [...prev, { key: `属性${prev.length + 1}`, value: '' }])
                }
              >
                <Plus size={13} aria-hidden="true" />
                添加属性
              </button>
            </div>

            {properties.length === 0 ? (
              <p className="rounded-md border border-dashed border-line px-3 py-3 text-center text-muted">
                暂无默认属性，可点击上方按钮添加
              </p>
            ) : (
              <div className="space-y-1.5">
                {properties.map((prop, index) => {
                  const pinned = visibleKeys.includes(prop.key.trim())
                  return (
                    <div key={index} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        title={pinned ? '取消外显' : '设为卡片默认外显'}
                        className={`grid size-7 shrink-0 place-items-center rounded border ${
                          pinned
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-line text-muted hover:text-ink'
                        }`}
                        onClick={() => togglePin(prop.key)}
                      >
                        <Pin size={13} aria-hidden="true" />
                      </button>
                      <input
                        type="text"
                        value={prop.key}
                        onChange={(e) => {
                          const nextKey = e.target.value
                          const prevKey = prop.key
                          setProperties((prev) =>
                            prev.map((item, idx) =>
                              idx === index ? { ...item, key: nextKey } : item
                            )
                          )
                          if (visibleKeys.includes(prevKey)) {
                            setVisibleKeys((prev) =>
                              prev.map((item) => (item === prevKey ? nextKey.trim() : item))
                            )
                          }
                        }}
                        placeholder="属性名"
                        className="h-7 w-28 rounded border border-line bg-panel px-2 text-xs"
                      />
                      <input
                        type="text"
                        value={prop.value}
                        onChange={(e) =>
                          setProperties((prev) =>
                            prev.map((item, idx) =>
                              idx === index ? { ...item, value: e.target.value } : item
                            )
                          )
                        }
                        placeholder="默认值"
                        className="h-7 min-w-0 flex-1 rounded border border-line bg-panel px-2 font-mono text-xs"
                      />
                      <button
                        type="button"
                        aria-label="删除属性"
                        className="grid size-7 shrink-0 place-items-center rounded text-muted hover:bg-workspace hover:text-rose-600"
                        onClick={() => {
                          const targetKey = prop.key.trim()
                          setProperties((prev) => prev.filter((_, idx) => idx !== index))
                          setVisibleKeys((prev) => prev.filter((item) => item !== targetKey))
                        }}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            className="h-8 rounded-md border border-line px-3.5 text-xs font-medium hover:bg-workspace"
            onClick={closeTemplateModal}
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-8 rounded-md bg-accent px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {saving ? '保存中...' : '保存模板'}
          </button>
        </footer>
      </form>
    </div>
  )
}
