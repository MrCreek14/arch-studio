import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  FilePlus2,
  PanelRightClose,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Video,
  X
} from 'lucide-react'
import { useState } from 'react'
import type {
  DirectorStep,
  PresentationRenderMode,
  PresentationScript,
  ResilienceDrill
} from '../../../../shared/schema'
import { canOrbitDirectorStep } from '../../utils/directorStep'
import { Select } from '../ui/Select'
import { VARIANT_LABELS } from './useResiliencePresentation'

const MODE_BADGE: Record<PresentationRenderMode, string> = {
  '2d': '2D',
  '3d-layered': '分层',
  '3d-sandbox': '沙盘'
}

interface NarrationSubtitleProps {
  step: DirectorStep | null
  stepIndex: number
  totalSteps: number
  className?: string
}

export function NarrationSubtitle({
  step,
  stepIndex,
  totalSteps,
  className
}: NarrationSubtitleProps): React.JSX.Element | null {
  if (!step || !step.narration.trim()) return null

  return (
    <div
      className={`pointer-events-none flex items-start gap-2.5 rounded-2xl border border-line bg-panel/95 px-4 py-2.5 text-ink shadow-lg backdrop-blur-md ${className ?? 'max-w-[min(82vw,760px)]'}`}
    >
      <span className="mt-0.5 shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white">
        {stepIndex + 1}/{totalSteps} · {step.title}
      </span>
      <p className="text-[13px] leading-5 text-ink">{step.narration}</p>
    </div>
  )
}

export interface StepEditorPanelProps {
  script: PresentationScript
  step: DirectorStep
  drills?: ResilienceDrill[]
  className?: string
  onClose: () => void
  onUpdateStep: (scriptId: string, stepId: string, patch: Partial<Omit<DirectorStep, 'id'>>) => void
  onDeleteStep?: (scriptId: string, stepId: string) => void
  onCaptureCurrentCamera?: (scriptId: string, stepId: string) => void
}

export function StepEditorPanel({
  script,
  step,
  drills,
  className,
  onClose,
  onUpdateStep,
  onDeleteStep,
  onCaptureCurrentCamera
}: StepEditorPanelProps): React.JSX.Element {
  return (
    <div
      role="dialog"
      aria-label={`编辑第 ${step.order} 幕步骤`}
      className={`presentation-card pointer-events-auto flex flex-col text-xs shadow-lg ${className ?? 'w-[min(92vw,520px)]'}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <span className="font-semibold text-ink">编辑第 {step.order} 幕步骤</span>
        <button
          type="button"
          aria-label="收起步骤编辑"
          className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
          onClick={onClose}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 flex flex-col gap-1">
            <span className="text-[11px] text-muted">步骤标题</span>
            <input
              type="text"
              value={step.title}
              onChange={(e) => onUpdateStep(script.id, step.id, { title: e.target.value })}
              className="h-7 rounded border border-line bg-panel px-2 text-xs"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-muted">停留秒数</span>
            <input
              type="number"
              min={2}
              max={45}
              value={step.durationSec}
              onChange={(e) => {
                const parsed = Number(e.target.value)
                if (!Number.isNaN(parsed) && parsed >= 2 && parsed <= 45) {
                  onUpdateStep(script.id, step.id, {
                    durationSec: Math.round(parsed)
                  })
                }
              }}
              className="h-7 rounded border border-line bg-panel px-2 font-mono text-xs"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'scene', label: '架构镜头' },
                { id: 'cover', label: '汇报封面' },
                { id: 'section', label: '章节过场' }
              ] as const
            ).map((kind) => (
              <button
                key={kind.id}
                type="button"
                onClick={() => onUpdateStep(script.id, step.id, { slideKind: kind.id })}
                className={`rounded border px-2 py-0.5 text-[11px] ${
                  (step.slideKind ?? 'scene') === kind.id
                    ? 'border-accent bg-accent-soft font-medium text-accent'
                    : 'border-line bg-workspace text-muted hover:text-ink'
                }`}
              >
                {kind.label}
              </button>
            ))}
          </div>

          {(step.slideKind ?? 'scene') === 'scene' && (
            <div className="flex items-center gap-1">
              {(
                [
                  { id: '3d-layered', label: '3D分层' },
                  { id: '3d-sandbox', label: '3D沙盘' },
                  { id: '2d', label: '2D平面' }
                ] as Array<{ id: PresentationRenderMode; label: string }>
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateStep(script.id, step.id, { renderMode: mode.id })}
                  className={`rounded border px-2 py-0.5 text-[11px] ${
                    step.renderMode === mode.id
                      ? 'border-accent bg-accent-soft font-medium text-accent'
                      : 'border-line bg-workspace text-muted hover:text-ink'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
              {canOrbitDirectorStep(step) && (
                <button
                  type="button"
                  aria-label="环绕"
                  aria-pressed={step.autoRotate === true}
                  className={`rounded border px-2 py-0.5 text-[11px] ${
                    step.autoRotate
                      ? 'border-accent bg-accent-soft font-medium text-accent'
                      : 'border-line bg-workspace text-muted hover:text-ink'
                  }`}
                  onClick={() => onUpdateStep(script.id, step.id, { autoRotate: !step.autoRotate })}
                >
                  环绕
                </button>
              )}
            </div>
          )}

          {canOrbitDirectorStep(step) && (
            <details className="space-y-2 rounded-md border border-line bg-workspace/70 p-2">
              <summary className="cursor-pointer text-muted">情景演练配置</summary>
              <Select
                value={step.architectureVariant ?? ''}
                ariaLabel="架构版本"
                className="w-full"
                options={[
                  { value: '', label: '沿用当前版本' },
                  { value: 'basic', label: VARIANT_LABELS.basic },
                  { value: 'ha', label: VARIANT_LABELS.ha }
                ]}
                onChange={(value) =>
                  onUpdateStep(script.id, step.id, {
                    architectureVariant: (value || undefined) as DirectorStep['architectureVariant']
                  })
                }
              />
              <Select
                value={step.drillId ?? ''}
                ariaLabel="情景演练"
                className="w-full"
                options={[
                  { value: '', label: '无演练' },
                  ...(drills ?? []).map((item) => ({ value: item.id, label: item.name }))
                ]}
                onChange={(value) =>
                  onUpdateStep(script.id, step.id, { drillId: value || undefined })
                }
              />
              {step.drillId && (
                <label className="flex items-center gap-1.5 text-muted">
                  <input
                    type="checkbox"
                    checked={step.autoCompareResult ?? false}
                    className="accent-accent"
                    onChange={(event) =>
                      onUpdateStep(script.id, step.id, { autoCompareResult: event.target.checked })
                    }
                  />
                  自动展开两版风险对比
                </label>
              )}
            </details>
          )}

          <div className="flex items-center gap-1.5">
            {onCaptureCurrentCamera && (
              <button
                type="button"
                className="inline-flex h-7 items-center gap-1 rounded border border-line bg-workspace px-2 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
                onClick={() => onCaptureCurrentCamera(script.id, step.id)}
              >
                <Camera size={12} aria-hidden="true" />
                更新为当前镜头
              </button>
            )}
            {onDeleteStep && script.steps.length > 1 && (
              <button
                type="button"
                className="inline-flex h-7 items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 text-[11px] font-medium text-rose-600 hover:bg-rose-100"
                onClick={() => {
                  onDeleteStep(script.id, step.id)
                  onClose()
                }}
              >
                <Trash2 size={12} aria-hidden="true" />
                删除
              </button>
            )}
          </div>
        </div>

        {(step.slideKind === 'cover' || step.slideKind === 'section') && (
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-muted">副标题 / 导语（显示在卡片中央）</span>
            <input
              type="text"
              value={step.slideSubtitle ?? ''}
              onChange={(e) =>
                onUpdateStep(script.id, step.id, {
                  slideSubtitle: e.target.value
                })
              }
              placeholder="例如：整体架构升级计划与实施重点"
              className="h-7 rounded border border-line bg-panel px-2 text-xs"
            />
          </label>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-muted">底部解说字幕（narration）</span>
          <textarea
            rows={2}
            value={step.narration}
            onChange={(e) => onUpdateStep(script.id, step.id, { narration: e.target.value })}
            className="resize-none rounded border border-line bg-panel px-2.5 py-1.5 text-xs leading-4"
          />
        </label>
      </div>
    </div>
  )
}

interface ScriptPlayerBarProps {
  scripts: PresentationScript[]
  activeScriptId: string | null
  activeStepIndex: number
  isPlaying: boolean
  editable?: boolean
  layout?: 'horizontal' | 'sidebar'
  editingStepId?: string | null
  onEditingStepChange?: (stepId: string | null) => void
  hideInlineEditor?: boolean
  directorOpen?: boolean
  videoConfigOpen?: boolean
  onCollapse?: () => void
  onSelectScript: (scriptId: string) => void
  onSelectStep: (index: number) => void
  onTogglePlay: () => void
  onPrevStep: () => void
  onNextStep: () => void
  onOpenAIDirector?: () => void
  onOpenVideoExport?: () => void
  onCreateManualScript?: () => void
  onAddCurrentStep?: () => void
  onAddSlideStep?: (kind: 'cover' | 'section') => void
  onConvertBookmarks?: () => void
  legacyBookmarkCount?: number
  onUpdateStep?: (
    scriptId: string,
    stepId: string,
    patch: Partial<Omit<DirectorStep, 'id'>>
  ) => void
  onDeleteStep?: (scriptId: string, stepId: string) => void
  onReorderSteps?: (scriptId: string, stepIds: string[]) => void
  onCaptureCurrentCamera?: (scriptId: string, stepId: string) => void
}

export function ScriptPlayerBar({
  scripts,
  activeScriptId,
  activeStepIndex,
  isPlaying,
  editable = false,
  layout = 'horizontal',
  editingStepId: controlledEditingStepId,
  onEditingStepChange,
  hideInlineEditor = false,
  directorOpen = false,
  videoConfigOpen = false,
  onCollapse,
  onSelectScript,
  onSelectStep,
  onTogglePlay,
  onPrevStep,
  onNextStep,
  onOpenAIDirector,
  onOpenVideoExport,
  onCreateManualScript,
  onAddCurrentStep,
  onAddSlideStep,
  onConvertBookmarks,
  legacyBookmarkCount = 0,
  onUpdateStep,
  onDeleteStep,
  onReorderSteps,
  onCaptureCurrentCamera
}: ScriptPlayerBarProps): React.JSX.Element {
  const [internalEditingStepId, setInternalEditingStepId] = useState<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)

  const editingStepId =
    controlledEditingStepId !== undefined ? controlledEditingStepId : internalEditingStepId
  const setEditingStepId = (
    next: string | null | ((prev: string | null) => string | null)
  ): void => {
    const resolved = typeof next === 'function' ? next(editingStepId) : next
    if (onEditingStepChange) {
      onEditingStepChange(resolved)
    } else {
      setInternalEditingStepId(resolved)
    }
  }

  const activeScript = scripts.find((item) => item.id === activeScriptId) ?? scripts[0] ?? null
  const steps = activeScript?.steps ?? []
  const editingStep =
    activeScript && editingStepId
      ? (activeScript.steps.find((s) => s.id === editingStepId) ?? null)
      : null

  const handleDropOnStep = (targetStepId: string): void => {
    if (
      !editable ||
      !activeScript ||
      !onReorderSteps ||
      !draggingId ||
      draggingId === targetStepId
    ) {
      setDraggingId(null)
      return
    }
    const ids = activeScript.steps.map((s) => s.id)
    const fromIdx = ids.indexOf(draggingId)
    const toIdx = ids.indexOf(targetStepId)
    if (fromIdx < 0 || toIdx < 0) {
      setDraggingId(null)
      return
    }
    const copy = [...ids]
    const [moved] = copy.splice(fromIdx, 1)
    copy.splice(toIdx, 0, moved)
    onReorderSteps(activeScript.id, copy)
    setDraggingId(null)
  }

  if (layout === 'sidebar') {
    const hasAddActions = Boolean(editable && activeScript && (onAddCurrentStep || onAddSlideStep))
    const hasToolActions = Boolean(
      editable && (onOpenAIDirector || (onOpenVideoExport && steps.length > 0))
    )

    return (
      <div className="pointer-events-auto flex min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-line bg-panel/95 text-xs shadow-xl backdrop-blur-md">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-muted">
            <Clapperboard size={13} className="shrink-0" aria-hidden="true" />
            {scripts.length > 1 && activeScript ? (
              <Select
                ariaLabel="选择演播剧本"
                size="sm"
                placement="auto"
                value={activeScript.id}
                onChange={(val) => onSelectScript(val)}
                options={scripts.map((item) => ({
                  value: item.id,
                  label: item.name
                }))}
                className="min-w-0 flex-1 bg-workspace font-medium"
              />
            ) : (
              <span className="truncate text-[11px] font-semibold text-ink">
                {activeScript?.name ?? '演播剧本'}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {steps.length > 0 && (
              <span className="rounded-full bg-workspace px-2 py-0.5 font-mono text-[10px] font-medium text-muted">
                {activeStepIndex + 1}/{steps.length}
              </span>
            )}
            {onCollapse && (
              <button
                type="button"
                title="收起演播控制栏"
                aria-label="收起演播控制栏"
                className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
                onClick={onCollapse}
              >
                <PanelRightClose size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 border-b border-line/70 px-3 py-2">
          <button
            type="button"
            disabled={steps.length === 0}
            className={`inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
              isPlaying
                ? 'bg-amber-500 text-white hover:bg-amber-600'
                : 'bg-accent text-white hover:opacity-90'
            }`}
            onClick={onTogglePlay}
          >
            {isPlaying ? (
              <>
                <Pause size={12} aria-hidden="true" />
                暂停
              </>
            ) : (
              <>
                <Play size={12} aria-hidden="true" />
                自动演播
              </>
            )}
          </button>

          <button
            type="button"
            title="上一幕"
            aria-label="上一幕"
            disabled={steps.length === 0}
            className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-workspace text-ink hover:border-accent hover:text-accent disabled:opacity-40"
            onClick={onPrevStep}
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>

          <button
            type="button"
            title="下一幕"
            aria-label="下一幕"
            disabled={steps.length === 0}
            className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-workspace text-ink hover:border-accent hover:text-accent disabled:opacity-40"
            onClick={onNextStep}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-2">
          {steps.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-line bg-workspace/45 p-3 text-[11px] text-muted">
              {!activeScript ? (
                <>
                  <span>{editable ? '暂无演播分镜，可手动创建或 AI 生成' : '暂无演播分镜'}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {editable && onCreateManualScript && (
                      <button
                        type="button"
                        className="presentation-action"
                        onClick={onCreateManualScript}
                      >
                        <FilePlus2 size={11} aria-hidden="true" />
                        新建手动剧本
                      </button>
                    )}
                    {editable && legacyBookmarkCount > 0 && onConvertBookmarks && (
                      <button
                        type="button"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-accent/40 bg-accent-soft px-2.5 text-[11px] font-medium text-accent hover:opacity-90"
                        onClick={onConvertBookmarks}
                      >
                        升格 {legacyBookmarkCount} 个旧书签
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <span>
                  {editable ? '当前剧本为空，点击下方「+ 镜头」捕获当前画面' : '暂无演播步骤'}
                </span>
              )}
            </div>
          ) : (
            steps.map((step, index) => {
              const isActive = index === activeStepIndex
              return (
                <div
                  key={step.id}
                  draggable={editable}
                  onDragStart={() => setDraggingId(step.id)}
                  onDragOver={(e) => {
                    if (editable && draggingId && draggingId !== step.id) {
                      e.preventDefault()
                    }
                  }}
                  onDrop={() => handleDropOnStep(step.id)}
                  onDragEnd={() => setDraggingId(null)}
                  className={`group flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 transition-colors ${
                    isActive
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line/80 bg-workspace/55 text-ink hover:border-accent/60'
                  } ${draggingId === step.id ? 'opacity-50' : ''}`}
                >
                  <button
                    type="button"
                    aria-expanded={editable ? editingStepId === step.id : undefined}
                    onClick={() => {
                      onSelectStep(index)
                      if (editable) setEditingStepId(step.id)
                    }}
                    title={editable ? `${step.title}（可拖拽调序）` : step.title}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <span className="shrink-0 font-mono text-[10px] font-semibold opacity-75">
                      {index + 1}.
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">{step.title}</span>
                    <span className="shrink-0 rounded bg-panel px-1.5 py-0.5 text-[10px] text-muted">
                      {MODE_BADGE[step.renderMode]} · {step.durationSec}s
                    </span>
                  </button>
                </div>
              )
            })
          )}
        </div>

        {(hasAddActions || hasToolActions) && (
          <div className="shrink-0 space-y-1.5 border-t border-line bg-workspace/50 p-2.5">
            {hasAddActions && (
              <div className="grid grid-cols-2 gap-1.5">
                {onAddCurrentStep && (
                  <button
                    type="button"
                    title="将当前画面视角与聚焦/溯源状态追加为新的一幕"
                    className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-line bg-panel px-2.5 text-[11px] font-medium text-ink hover:border-accent hover:text-accent ${
                      !onAddSlideStep ? 'col-span-2' : ''
                    }`}
                    onClick={onAddCurrentStep}
                  >
                    <Plus size={12} aria-hidden="true" />
                    镜头
                  </button>
                )}
                {onAddSlideStep && (
                  <button
                    type="button"
                    title="插入汇报封面或章节过场卡"
                    className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-line bg-panel px-2.5 text-[11px] font-medium text-ink hover:border-accent hover:text-accent ${
                      !onAddCurrentStep ? 'col-span-2' : ''
                    }`}
                    onClick={() => onAddSlideStep(steps.length === 0 ? 'cover' : 'section')}
                  >
                    <Plus size={12} aria-hidden="true" />
                    {steps.length === 0 ? '封面' : '章节'}
                  </button>
                )}
              </div>
            )}

            {hasToolActions && (
              <div className="grid grid-cols-2 gap-1.5">
                {onOpenAIDirector && (
                  <button
                    type="button"
                    className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                      directorOpen
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-panel text-ink hover:border-accent hover:text-accent'
                    } ${!(onOpenVideoExport && steps.length > 0) ? 'col-span-2' : ''}`}
                    onClick={onOpenAIDirector}
                  >
                    <Sparkles size={12} className="text-accent" aria-hidden="true" />
                    AI 规划流程
                  </button>
                )}
                {onOpenVideoExport && steps.length > 0 && (
                  <button
                    type="button"
                    className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                      videoConfigOpen
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-panel text-ink hover:border-accent hover:text-accent'
                    } ${!onOpenAIDirector ? 'col-span-2' : ''}`}
                    onClick={onOpenVideoExport}
                  >
                    <Video size={12} aria-hidden="true" />
                    录制视频
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="pointer-events-auto relative flex flex-col items-center gap-2">
      {!hideInlineEditor && editable && editingStep && activeScript && onUpdateStep && (
        <StepEditorPanel
          script={activeScript}
          step={editingStep}
          onClose={() => setEditingStepId(null)}
          onUpdateStep={onUpdateStep}
          onDeleteStep={onDeleteStep}
          onCaptureCurrentCamera={onCaptureCurrentCamera}
        />
      )}

      <div className="flex max-w-[94vw] items-center gap-1.5 rounded-full border border-line bg-panel/92 px-3 py-1.5 text-xs shadow-lg backdrop-blur-md">
        <div className="flex shrink-0 items-center gap-1 pr-1 text-muted">
          <Clapperboard size={13} aria-hidden="true" />
          {scripts.length > 1 && activeScript ? (
            <Select
              ariaLabel="选择演播剧本"
              size="sm"
              placement="top"
              value={activeScript.id}
              onChange={(val) => onSelectScript(val)}
              options={scripts.map((item) => ({
                value: item.id,
                label: item.name
              }))}
              className="max-w-[140px] bg-workspace font-medium"
            />
          ) : (
            <span className="hidden max-w-[120px] truncate text-[11px] font-medium text-ink sm:inline">
              {activeScript?.name ?? '演播剧本'}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={steps.length === 0}
          className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors disabled:opacity-40 ${
            isPlaying
              ? 'bg-amber-500 text-white hover:bg-amber-600'
              : 'bg-accent text-white hover:opacity-90'
          }`}
          onClick={onTogglePlay}
        >
          {isPlaying ? (
            <>
              <Pause size={12} aria-hidden="true" />
              暂停
            </>
          ) : (
            <>
              <Play size={12} aria-hidden="true" />
              自动演播
            </>
          )}
        </button>

        <button
          type="button"
          title="上一幕"
          aria-label="上一幕"
          disabled={steps.length === 0}
          className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-workspace text-ink hover:border-accent hover:text-accent disabled:opacity-40"
          onClick={onPrevStep}
        >
          <ChevronLeft size={14} aria-hidden="true" />
        </button>

        <div className="flex max-w-[44vw] items-center gap-1.5 overflow-x-auto px-0.5">
          {steps.length === 0 ? (
            <div className="flex items-center gap-1.5 px-1 text-[11px] text-muted">
              {!activeScript ? (
                <>
                  <span>{editable ? '暂无演播分镜，可手动创建或 AI 生成' : '暂无演播分镜'}</span>
                  {editable && onCreateManualScript && (
                    <button
                      type="button"
                      className="inline-flex h-6 items-center gap-1 rounded-full border border-line bg-workspace px-2 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
                      onClick={onCreateManualScript}
                    >
                      <FilePlus2 size={11} aria-hidden="true" />
                      新建手动剧本
                    </button>
                  )}
                  {editable && legacyBookmarkCount > 0 && onConvertBookmarks && (
                    <button
                      type="button"
                      className="inline-flex h-6 items-center gap-1 rounded-full border border-accent/40 bg-accent-soft px-2 text-[11px] font-medium text-accent hover:opacity-90"
                      onClick={onConvertBookmarks}
                    >
                      升格 {legacyBookmarkCount} 个旧书签
                    </button>
                  )}
                </>
              ) : (
                <span>
                  {editable ? '当前剧本为空，点击右侧「+ 镜头」捕获当前画面' : '暂无演播步骤'}
                </span>
              )}
            </div>
          ) : (
            steps.map((step, index) => {
              const isActive = index === activeStepIndex
              return (
                <div
                  key={step.id}
                  draggable={editable}
                  onDragStart={() => setDraggingId(step.id)}
                  onDragOver={(e) => {
                    if (editable && draggingId && draggingId !== step.id) {
                      e.preventDefault()
                    }
                  }}
                  onDrop={() => handleDropOnStep(step.id)}
                  onDragEnd={() => setDraggingId(null)}
                  className={`group flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 transition-colors ${
                    isActive
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-workspace/70 text-ink hover:border-accent/60'
                  } ${draggingId === step.id ? 'opacity-50' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectStep(index)}
                    title={editable ? `${step.title}（可拖拽调序）` : step.title}
                    className="flex items-center gap-1.5 text-left"
                  >
                    <span className="font-mono text-[10px] font-semibold opacity-75">
                      {index + 1}.
                    </span>
                    <span className="max-w-[110px] truncate font-medium">{step.title}</span>
                    <span className="rounded bg-panel px-1 py-0.2 text-[10px] text-muted">
                      {MODE_BADGE[step.renderMode]} · {step.durationSec}s
                    </span>
                  </button>

                  {editable && (
                    <button
                      type="button"
                      title="编辑本幕字幕/时长/镜头"
                      className={`rounded p-0.5 text-muted hover:text-accent ${
                        isActive ? 'inline-flex' : 'hidden group-hover:inline-flex'
                      }`}
                      onClick={() => {
                        onSelectStep(index)
                        setEditingStepId((prev) => (prev === step.id ? null : step.id))
                      }}
                    >
                      <Pencil size={11} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )
            })
          )}
        </div>

        <button
          type="button"
          title="下一幕"
          aria-label="下一幕"
          disabled={steps.length === 0}
          className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-workspace text-ink hover:border-accent hover:text-accent disabled:opacity-40"
          onClick={onNextStep}
        >
          <ChevronRight size={14} aria-hidden="true" />
        </button>

        {editable && activeScript && onAddCurrentStep && (
          <button
            type="button"
            title="将当前画面视角与聚焦/溯源状态追加为新的一幕"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-line bg-workspace px-2.5 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
            onClick={onAddCurrentStep}
          >
            <Plus size={12} aria-hidden="true" />
            镜头
          </button>
        )}

        {editable && activeScript && onAddSlideStep && (
          <button
            type="button"
            title="插入汇报封面或章节过场卡"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-line bg-workspace px-2.5 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
            onClick={() => onAddSlideStep(steps.length === 0 ? 'cover' : 'section')}
          >
            <Plus size={12} aria-hidden="true" />
            {steps.length === 0 ? '封面' : '章节'}
          </button>
        )}

        {editable && onOpenAIDirector && (
          <button
            type="button"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-line bg-workspace px-2.5 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
            onClick={onOpenAIDirector}
          >
            <Sparkles size={12} className="text-accent" aria-hidden="true" />
            AI 规划流程
          </button>
        )}

        {editable && onOpenVideoExport && steps.length > 0 && (
          <button
            type="button"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-line bg-workspace px-2.5 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
            onClick={onOpenVideoExport}
          >
            <Video size={12} aria-hidden="true" />
            录制视频
          </button>
        )}
      </div>
    </div>
  )
}
