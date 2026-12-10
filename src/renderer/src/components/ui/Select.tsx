import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectProps {
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel?: string
  disabled?: boolean
  className?: string
  size?: 'sm' | 'md'
  placement?: 'auto' | 'top' | 'bottom'
}

interface MenuPosition {
  left: number
  width: number
  top?: number
  bottom?: number
  maxHeight: number
  direction: 'top' | 'bottom'
}

export function Select({
  value,
  options,
  onChange,
  placeholder = '请选择',
  ariaLabel,
  disabled = false,
  className = '',
  size = 'md',
  placement = 'auto'
}: SelectProps): React.JSX.Element {
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null)

  const selectedOption = options.find((opt) => opt.value === value)

  const computeMenuPosition = (): MenuPosition | null => {
    const el = triggerRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    const gap = 4
    const viewportMargin = 8
    const spaceBelow = window.innerHeight - rect.bottom - viewportMargin
    const spaceAbove = rect.top - viewportMargin
    const estimatedHeight = Math.min(240, Math.max(40, options.length * 30 + 8))

    const openUp =
      placement === 'top' ||
      (placement === 'auto' && spaceBelow < estimatedHeight && spaceAbove > spaceBelow)

    const width = Math.max(rect.width, size === 'sm' ? 132 : 120)
    const maxLeft = Math.max(viewportMargin, window.innerWidth - width - viewportMargin)
    const left = Math.min(rect.left, maxLeft)

    if (openUp) {
      return {
        left,
        width,
        bottom: window.innerHeight - rect.top + gap,
        maxHeight: Math.max(110, Math.min(240, spaceAbove - gap)),
        direction: 'top'
      }
    }

    return {
      left,
      width,
      top: rect.bottom + gap,
      maxHeight: Math.max(110, Math.min(240, spaceBelow - gap)),
      direction: 'bottom'
    }
  }

  const handleToggle = (): void => {
    if (disabled) return
    if (open) {
      setOpen(false)
      return
    }
    const nextPos = computeMenuPosition()
    if (nextPos) {
      setMenuPos(nextPos)
      setOpen(true)
    }
  }

  useEffect(() => {
    if (!open) return

    const onMouseDown = (event: MouseEvent): void => {
      const target = event.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setOpen(false)
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }

    const onScrollOrResize = (event: Event): void => {
      if (
        event.type === 'scroll' &&
        event.target instanceof Node &&
        menuRef.current?.contains(event.target)
      ) {
        return
      }
      setOpen(false)
    }

    document.addEventListener('mousedown', onMouseDown)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)

    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [open])

  const triggerSizeClass =
    size === 'sm' ? 'h-6 rounded-md px-2 text-[11px]' : 'h-8 rounded-md px-2.5 text-xs'

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          handleToggle()
        }}
        className={`inline-flex items-center justify-between gap-2 border border-line bg-panel text-left text-ink transition-colors hover:border-slate-300 disabled:cursor-not-allowed disabled:opacity-50 ${triggerSizeClass} ${className}`}
      >
        <span className={`min-w-0 truncate ${selectedOption ? 'text-ink' : 'text-muted'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          size={size === 'sm' ? 12 : 13}
          className={`shrink-0 text-muted transition-transform duration-150 ${
            open ? 'rotate-180 text-ink' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: menuPos.left,
              width: menuPos.width,
              top: menuPos.top,
              bottom: menuPos.bottom,
              maxHeight: menuPos.maxHeight
            }}
            className="z-[80] overflow-y-auto rounded-lg border border-line bg-panel p-1 shadow-lg"
          >
            {options.length === 0 ? (
              <div className="px-2.5 py-2 text-center text-[11px] text-muted">暂无可选项</div>
            ) : (
              options.map((option) => {
                const isSelected = option.value === value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={option.disabled}
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      if (option.disabled) return
                      setOpen(false)
                      if (option.value !== value) {
                        onChange(option.value)
                      }
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      isSelected
                        ? 'bg-accent-soft/80 font-medium text-accent'
                        : 'text-ink hover:bg-workspace'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {isSelected && <Check size={12} className="shrink-0" aria-hidden="true" />}
                  </button>
                )
              })
            )}
          </div>,
          document.body
        )}
    </>
  )
}
