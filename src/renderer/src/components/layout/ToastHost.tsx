import { CheckCircle2, X } from 'lucide-react'
import { useEffect } from 'react'
import { useUiStore } from '../../store/uiStore'

export function ToastHost(): React.JSX.Element | null {
  const toast = useUiStore((state) => state.toast)
  const currentView = useUiStore((state) => state.currentView)
  const dismissToast = useUiStore((state) => state.dismissToast)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => {
      dismissToast()
    }, toast.durationMs ?? 3200)
    return () => window.clearTimeout(timer)
  }, [toast, dismissToast])

  if (!toast) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 z-[90] flex justify-center px-4 ${
        currentView === 'editor' ? 'top-[96px]' : 'top-[52px]'
      }`}
    >
      <div className="pointer-events-auto flex max-w-xl items-center gap-2.5 rounded-lg border border-line bg-panel px-3.5 py-2 text-xs text-ink shadow-lg">
        <CheckCircle2 size={14} className="shrink-0 text-emerald-600" aria-hidden="true" />
        <span className="truncate">{toast.message}</span>
        {toast.actions?.map((item) => (
          <button
            key={item.label}
            type="button"
            className={
              item.variant === 'danger'
                ? 'shrink-0 rounded px-2 py-0.5 text-xs font-medium text-rose-600 hover:bg-rose-50'
                : 'shrink-0 rounded px-2 py-0.5 text-xs font-medium text-accent hover:bg-accent-soft'
            }
            onClick={() => {
              item.onClick()
              dismissToast()
            }}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          aria-label="关闭提示"
          className="rounded p-0.5 text-muted hover:bg-workspace hover:text-ink"
          onClick={dismissToast}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
