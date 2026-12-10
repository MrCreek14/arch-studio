import {
  ArrowLeft,
  Check,
  Copy,
  Library,
  Minus,
  Moon,
  Settings,
  Sparkles,
  Square,
  Sun,
  Type,
  X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { WindowStateInfo } from '../../../../shared/ipc-channels'
import { FONT_PRESETS } from '../../lib/fontPresets'
import { useUiStore } from '../../store/uiStore'
import { StratumLogo } from '../brand/StratumLogo'

interface TitleBarProps {
  onBackToGallery: () => void
}

function WindowControls({ isMaximized }: { isMaximized: boolean }): React.JSX.Element {
  return (
    <div className="titlebar-no-drag ml-1 flex h-10 shrink-0 items-center">
      <button
        type="button"
        aria-label="最小化"
        title="最小化"
        onClick={() => void window.archAPI.window.minimize()}
        className="grid h-10 w-[46px] place-items-center text-muted transition-colors hover:bg-workspace hover:text-ink"
      >
        <Minus size={14} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={isMaximized ? '向下还原' : '最大化'}
        title={isMaximized ? '向下还原' : '最大化'}
        onClick={() => void window.archAPI.window.toggleMaximize()}
        className="grid h-10 w-[46px] place-items-center text-muted transition-colors hover:bg-workspace hover:text-ink"
      >
        {isMaximized ? (
          <Copy size={12} strokeWidth={1.75} className="-scale-x-100" aria-hidden="true" />
        ) : (
          <Square size={12} strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        aria-label="关闭"
        title="关闭"
        onClick={() => void window.archAPI.window.close()}
        className="grid h-10 w-[46px] place-items-center text-muted transition-colors hover:bg-[#E81123] hover:text-white"
      >
        <X size={15} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  )
}

export function TitleBar({ onBackToGallery }: TitleBarProps): React.JSX.Element | null {
  const currentView = useUiStore((state) => state.currentView)
  const isPresenting = useUiStore((state) => state.isPresenting)
  const theme = useUiStore((state) => state.theme)
  const toggleTheme = useUiStore((state) => state.toggleTheme)
  const fontPreset = useUiStore((state) => state.fontPreset)
  const setFontPreset = useUiStore((state) => state.setFontPreset)
  const openAIConfigModal = useUiStore((state) => state.openAIConfigModal)
  const openTemplateManager = useUiStore((state) => state.openTemplateManager)

  const [settingsOpen, setSettingsOpen] = useState(false)
  const settingsRef = useRef<HTMLDivElement>(null)
  const [windowState, setWindowState] = useState<WindowStateInfo>({
    platform: 'win32',
    isMaximized: false
  })

  useEffect(() => {
    if (!settingsOpen) return
    const handleOutside = (event: MouseEvent): void => {
      if (settingsRef.current && !settingsRef.current.contains(event.target as Node)) {
        setSettingsOpen(false)
      }
    }
    const handleEsc = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSettingsOpen(false)
    }
    window.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      window.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [settingsOpen])

  useEffect(() => {
    let mounted = true
    void window.archAPI.window
      .getState()
      .then((state) => {
        if (mounted) setWindowState(state)
      })
      .catch(() => undefined)

    const unsubscribe = window.archAPI.window.onStateChanged((next) => {
      setWindowState(next)
    })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [])

  if (isPresenting) {
    return null
  }

  const isMac = windowState.platform === 'darwin'

  return (
    <header
      onDoubleClick={(event) => {
        const target = event.target as HTMLElement
        if (target.closest('.titlebar-no-drag')) return
        void window.archAPI.window.toggleMaximize()
      }}
      className={`titlebar-drag flex h-10 shrink-0 items-center justify-between border-b border-line bg-panel ${
        isMac ? 'pl-[78px] pr-3' : 'pl-3 pr-0'
      }`}
    >
      {currentView === 'gallery' ? (
        <div className="flex flex-1 items-center justify-between">
          <div className="flex items-center gap-2">
            <StratumLogo size={20} />
            <span className="text-[13px] font-semibold tracking-tight text-ink">层构</span>
            <span className="font-mono text-[11px] font-medium tracking-wider text-muted">
              Stratum
            </span>
          </div>
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToGallery}
            title="保存并返回架构画廊"
            className="titlebar-no-drag inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted transition-colors hover:bg-workspace hover:text-ink"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>返回首页</span>
          </button>

          <span className="h-4 w-px shrink-0 bg-line" aria-hidden="true" />

          <div className="flex min-w-0 items-center gap-1.5">
            <StratumLogo size={16} />
            <span className="text-xs font-medium text-muted">层构</span>
          </div>
        </div>
      )}

      <div className="titlebar-no-drag flex shrink-0 items-center gap-1 pr-1">
        <button
          type="button"
          title={theme === 'light' ? '切换深色外观' : '切换浅色外观'}
          aria-label="切换外观"
          className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-workspace hover:text-ink"
          onClick={toggleTheme}
        >
          {theme === 'light' ? (
            <Moon size={13} aria-hidden="true" />
          ) : (
            <Sun size={13} aria-hidden="true" />
          )}
        </button>

        <div ref={settingsRef} className="relative">
          <button
            type="button"
            title="全局设置（AI 配置 / 模板库 / 外观）"
            aria-label="设置"
            aria-expanded={settingsOpen}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted transition-colors hover:bg-workspace hover:text-ink"
            onClick={() => setSettingsOpen((prev) => !prev)}
          >
            <Settings size={13} aria-hidden="true" />
            <span className="hidden sm:inline">设置</span>
          </button>

          {settingsOpen && (
            <div className="absolute right-0 top-8 z-50 w-64 rounded-lg border border-line bg-panel py-1 text-xs shadow-xl">
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-workspace"
                onClick={() => {
                  setSettingsOpen(false)
                  openAIConfigModal()
                }}
              >
                <Sparkles size={13} className="text-accent" aria-hidden="true" />
                <span>AI 模型与脱敏配置</span>
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-workspace"
                onClick={() => {
                  setSettingsOpen(false)
                  openTemplateManager()
                }}
              >
                <Library size={13} className="text-muted" aria-hidden="true" />
                <span>全局模板库管理</span>
              </button>
              <div className="my-1 border-t border-line" />
              <div className="px-3 py-1.5">
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <Type size={12} aria-hidden="true" />
                  <span>字体方案</span>
                </div>
                <div className="space-y-0.5" role="radiogroup" aria-label="字体方案">
                  {FONT_PRESETS.map((preset) => {
                    const active = fontPreset === preset.id
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setFontPreset(preset.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                          active ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-workspace'
                        }`}
                      >
                        <div className="min-w-0">
                          <div
                            className="truncate text-xs font-medium"
                            style={{ fontFamily: preset.previewFontFamily }}
                          >
                            {preset.label}
                          </div>
                          <div className="truncate text-[10px] text-muted">
                            {preset.description}
                          </div>
                        </div>
                        {active && (
                          <Check size={13} className="shrink-0 text-accent" aria-hidden="true" />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
              <div className="my-1 border-t border-line" />
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-workspace"
                onClick={() => {
                  toggleTheme()
                  setSettingsOpen(false)
                }}
              >
                {theme === 'light' ? (
                  <Moon size={13} className="text-muted" aria-hidden="true" />
                ) : (
                  <Sun size={13} className="text-muted" aria-hidden="true" />
                )}
                <span>{theme === 'light' ? '切换为深色外观' : '切换为浅色外观'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {!isMac && <WindowControls isMaximized={windowState.isMaximized} />}
    </header>
  )
}
