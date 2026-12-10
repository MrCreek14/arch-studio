import { X } from 'lucide-react'
import type { EdgeTemplate } from '../../../../shared/schema'
import { RELATION_CATEGORY_META } from '../../lib/archMeta'
import { useTemplateStore } from '../../store/templateStore'

interface EdgePresetPopoverProps {
  x: number
  y: number
  onSelect: (template: EdgeTemplate) => void
  onClose: () => void
}

export function EdgePresetPopover({
  x,
  y,
  onSelect,
  onClose
}: EdgePresetPopoverProps): React.JSX.Element {
  const edgeTemplates = useTemplateStore((state) => state.edges)

  return (
    <div
      data-export-ignore="true"
      data-overlay-keep="true"
      style={{
        left: Math.max(12, x),
        top: Math.max(12, y),
        transform: 'translate(-50%, -115%)'
      }}
      onClick={(e) => e.stopPropagation()}
      className="absolute z-30 flex max-w-md flex-col gap-1.5 rounded-xl border border-line bg-panel p-2 text-xs shadow-lg"
    >
      <div className="flex items-center justify-between gap-3 px-1">
        <span className="text-[11px] font-medium text-muted">选择连线预设（可选）</span>
        <button
          type="button"
          aria-label="关闭预设"
          className="rounded p-0.5 text-muted hover:bg-workspace hover:text-ink"
          onClick={onClose}
        >
          <X size={12} aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {edgeTemplates.map((tpl) => {
          const color = tpl.color ?? RELATION_CATEGORY_META[tpl.category].defaultColor
          return (
            <button
              key={tpl.id}
              type="button"
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-workspace px-2.5 py-1 text-xs font-medium text-ink hover:border-accent hover:bg-accent-soft hover:text-accent"
              onClick={() => onSelect(tpl)}
            >
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
              <span>{tpl.name}</span>
              {tpl.shortLabelPattern && (
                <span className="font-mono text-[10px] text-muted">{tpl.shortLabelPattern}</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
