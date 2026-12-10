import { Layers, Sparkles, X } from 'lucide-react'
import { STARTER_BLUEPRINTS, type StarterBlueprintMeta } from '../../lib/starterBlueprints'

interface BlueprintPickerModalProps {
  open: boolean
  onClose: () => void
  onSelectBlueprint: (blueprint: StarterBlueprintMeta) => void
}

export function BlueprintPickerModal({
  open,
  onClose,
  onSelectBlueprint
}: BlueprintPickerModalProps): React.JSX.Element | null {
  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="选择行业参考架构蓝图"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-accent" aria-hidden="true" />
            <div>
              <h2 className="text-[15px] font-semibold text-ink">行业经典参考架构蓝图库</h2>
              <p className="text-[11px] text-muted">
                一键基于成熟全栈蓝图创建方案，含 3D 分层与演示剧本，可直接二次修改
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
          {STARTER_BLUEPRINTS.map((bp) => (
            <button
              key={bp.id}
              type="button"
              onClick={() => onSelectBlueprint(bp)}
              className="group flex flex-col items-start gap-2 rounded-xl border border-line bg-workspace/50 p-4 text-left transition-all hover:border-accent hover:bg-accent-soft/40 hover:shadow-sm"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="rounded bg-panel px-2 py-0.5 text-[10px] font-medium text-accent shadow-2xs">
                  {bp.categoryTag}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted">
                  <Layers size={11} aria-hidden="true" />
                  {bp.assetCount} 资源 · {bp.relationCount} 链路
                </span>
              </div>
              <div className="text-sm font-semibold text-ink group-hover:text-accent">
                {bp.name}
              </div>
              <p className="text-[11.5px] leading-4 text-muted">{bp.summary}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
