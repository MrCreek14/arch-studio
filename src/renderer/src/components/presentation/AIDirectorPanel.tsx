import {
  ChevronDown,
  ChevronRight,
  Loader2,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  X
} from 'lucide-react'
import { nanoid } from 'nanoid'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { SafeAIProviderConfig } from '../../../../shared/ipc-channels'
import { buildRedactedArchitectureDigest } from '../../../../shared/redactor'
import type { PresentationScript } from '../../../../shared/schema'
import { buildPresentationScriptFromRaw } from '../../scene3d/cameraMath'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'

const SCENARIO_PRESETS = [
  {
    label: '高层 3 分钟总览',
    prompt:
      '面向客户高层做 3 分钟总览汇报：先用 3D 分层视角自底向上总览物理机与网络隔离，再切入沙盘并高亮核心业务高可用链路，最后总结整体扩展性与稳定性。'
  },
  {
    label: '核心业务全链路穿透',
    prompt:
      '做全链路穿透技术讲解：从入口安全网关与统一入口进入，沿核心业务调用链追踪至缓存与主从数据库，若有核心服务的内部详情子画布则自动下钻拆解内部模块。'
  },
  {
    label: '基础设施与部署清单解读',
    prompt:
      '面向运维与架构评审团队：重点展示 3D 沙盘下的宿主机资源分布、单机多模块承载归属、关键端口策略以及核心中间件连接关系。'
  }
] as const

interface AIDirectorPanelProps {
  open: boolean
  className?: string
  onClose: () => void
  onScriptCreated: (script: PresentationScript) => void
}

export function AIDirectorPanel({
  open,
  className,
  onClose,
  onScriptCreated
}: AIDirectorPanelProps): React.JSX.Element | null {
  if (!open) return null
  return (
    <AIDirectorPanelContent
      className={className}
      onClose={onClose}
      onScriptCreated={onScriptCreated}
    />
  )
}

function AIDirectorPanelContent({
  className,
  onClose,
  onScriptCreated
}: {
  className?: string
  onClose: () => void
  onScriptCreated: (script: PresentationScript) => void
}): React.JSX.Element {
  const project = useProjectStore((state) => state.project)
  const addScript = useProjectStore((state) => state.addScript)
  const openAIConfigModal = useUiStore((state) => state.openAIConfigModal)
  const showToast = useUiStore((state) => state.showToast)

  const [config, setConfig] = useState<SafeAIProviderConfig | null>(null)
  const [prompt, setPrompt] = useState<string>(SCENARIO_PRESETS[0].prompt)
  const [modelMode, setModelMode] = useState<string>('deepseek-chat')
  const [digestExpanded, setDigestExpanded] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [statusText, setStatusText] = useState('')
  const [reasoningText, setReasoningText] = useState('')
  const [reasoningExpanded, setReasoningExpanded] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const requestIdRef = useRef<string | null>(null)
  const reasoningRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    void window.archAPI.ai
      .getConfig()
      .then((cfg) => {
        if (!active) return
        setConfig(cfg)
        setModelMode(cfg.model)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!generating) return
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [generating])

  useEffect(() => {
    const unsubscribe = window.archAPI.ai.onStreamChunk((event) => {
      if (!requestIdRef.current || event.requestId !== requestIdRef.current) return
      if (event.phase === 'status' && event.message) {
        setStatusText(event.message)
      } else if (event.phase === 'reasoning' && event.delta) {
        setReasoningText((prev) => prev + event.delta)
      } else if (event.phase === 'content') {
        setStatusText('正在整理并校验镜头剧本 JSON...')
      }
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    if (reasoningRef.current) {
      reasoningRef.current.scrollTop = reasoningRef.current.scrollHeight
    }
  }, [reasoningText])

  const redactionDigest = useMemo(() => {
    return buildRedactedArchitectureDigest(project, {
      enableAutoRedaction: config?.enableAutoRedaction ?? true,
      customRedactionKeywords: config?.customRedactionKeywords ?? []
    })
  }, [config?.customRedactionKeywords, config?.enableAutoRedaction, project])

  const isDeepSeek = (config?.baseUrl ?? '').toLowerCase().includes('deepseek')

  const handleGenerate = async (): Promise<void> => {
    const totalAssets = Object.keys(project.assets).length
    if (totalAssets === 0) {
      setError('当前画布暂无架构节点，请先搭建至少 1 个资产节点后再生成剧本')
      return
    }

    const requestId = nanoid()
    requestIdRef.current = requestId
    setError(null)
    setElapsedSec(0)
    setReasoningText('')
    setStatusText('正在安全脱敏架构拓扑...')
    setGenerating(true)

    try {
      const rawScript = await window.archAPI.ai.generateScript({
        requestId,
        project,
        userPrompt: prompt,
        modelOverride: modelMode
      })
      const finalScript = buildPresentationScriptFromRaw(project, rawScript)
      addScript(finalScript)
      showToast(`已生成 ${finalScript.steps.length} 步演播剧本「${finalScript.name}」`)
      onScriptCreated(finalScript)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成演播剧本失败，请检查 AI 配置后重试')
    } finally {
      setGenerating(false)
      requestIdRef.current = null
    }
  }

  const handleCancel = (): void => {
    if (requestIdRef.current) {
      void window.archAPI.ai.cancelGenerate(requestIdRef.current)
    }
  }

  const latestReasoningLine = reasoningText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .pop()

  return (
    <div
      role="dialog"
      aria-label="AI 规划演播流程"
      className={`pointer-events-auto flex flex-col overflow-hidden rounded-2xl border border-line bg-panel/95 shadow-2xl backdrop-blur-md ${className ?? 'w-[min(92vw,580px)]'}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
            <Sparkles size={14} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-xs font-semibold text-ink">AI 导演规划演播流程</h3>
            <p className="text-[11px] leading-4 text-muted">
              AI 仅编排叙事与语义镜头，3D 机位由本地数学引擎 100% 精准解算
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-workspace px-2 text-[11px] text-muted hover:border-accent hover:text-accent"
            onClick={openAIConfigModal}
          >
            <Settings2 size={12} aria-hidden="true" />
            配置 AI
          </button>
          <button
            type="button"
            aria-label="收起 AI 导演面板"
            disabled={generating}
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink disabled:opacity-40"
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {SCENARIO_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={generating}
              onClick={() => setPrompt(preset.prompt)}
              className="rounded-full border border-line bg-workspace/70 px-2.5 py-1 text-[11px] font-medium text-ink transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          disabled={generating}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="输入本次汇报的受众、时长或关注链路，例如：给客户高层做 2 分钟汇报，先看物理高可用再拆解订单链路..."
          className="w-full resize-none rounded-lg border border-line bg-panel px-3 py-2 text-xs leading-5 text-ink disabled:bg-workspace/60"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-line bg-workspace p-0.5 text-[11px]">
            {isDeepSeek || modelMode.startsWith('deepseek-') ? (
              <>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => setModelMode('deepseek-chat')}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    modelMode === 'deepseek-chat'
                      ? 'bg-panel text-accent shadow-2xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  极速 · DeepSeek-Chat
                </button>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => setModelMode('deepseek-reasoner')}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    modelMode === 'deepseek-reasoner'
                      ? 'bg-panel text-accent shadow-2xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  深度 · DeepSeek-Reasoner
                </button>
              </>
            ) : (
              <span className="px-2.5 py-1 font-mono text-muted">
                当前模型：{modelMode || config?.model || '未配置'}
              </span>
            )}
          </div>

          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted hover:bg-workspace hover:text-ink"
            onClick={() => setDigestExpanded((v) => !v)}
          >
            <ShieldCheck size={13} className="text-emerald-600" aria-hidden="true" />
            <span>
              查看脱敏摘要（已脱敏 {redactionDigest.redactedCount} 项 · 约{' '}
              {redactionDigest.tokenEstimate} tokens）
            </span>
            {digestExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        </div>

        {digestExpanded && (
          <div className="rounded-lg border border-line bg-workspace/70 p-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px] text-muted">
              <span>以下文本为即将发往模型的全部内容（已剔除坐标并替换内网 IP/密钥）：</span>
            </div>
            <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] leading-4 text-ink">
              {redactionDigest.digestText}
            </pre>
          </div>
        )}

        {generating && (
          <div className="space-y-1.5 rounded-lg border border-accent/30 bg-accent-soft/40 p-3">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-medium text-accent">
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                <span>{statusText || 'DeepSeek 正在梳理架构脉络...'}</span>
                <span className="font-mono text-muted">({elapsedSec}s)</span>
              </div>
              {reasoningText && (
                <button
                  type="button"
                  className="text-[11px] text-accent hover:underline"
                  onClick={() => setReasoningExpanded((v) => !v)}
                >
                  {reasoningExpanded ? '收起思考过程' : '展开完整思考'}
                </button>
              )}
            </div>

            {reasoningText && (
              <div
                ref={reasoningRef}
                className={`overflow-auto rounded border border-line/70 bg-panel/80 px-2.5 py-1.5 font-mono text-[11px] leading-4 text-muted ${
                  reasoningExpanded ? 'max-h-32 whitespace-pre-wrap' : 'truncate whitespace-nowrap'
                }`}
              >
                {reasoningExpanded ? reasoningText : latestReasoningLine || '正在推理拓扑路径...'}
              </div>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700"
          >
            <span>{error}</span>
            {error.includes('Key') && (
              <button
                type="button"
                className="shrink-0 font-medium underline"
                onClick={openAIConfigModal}
              >
                去配置
              </button>
            )}
          </div>
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-line bg-workspace/40 px-4 py-2.5">
        <span className="min-w-0 truncate text-[11px] text-muted">
          {config?.hasApiKey
            ? `已连接配置：${config.maskedApiKey}`
            : config?.baseUrl.includes('127.0.0.1') || config?.baseUrl.includes('localhost')
              ? '本地模型模式'
              : '尚未设置 API Key'}
        </span>

        <div className="flex shrink-0 items-center gap-2">
          {generating ? (
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-panel px-3.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
              onClick={handleCancel}
            >
              <Square size={12} aria-hidden="true" />
              取消生成
            </button>
          ) : (
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-medium text-white shadow-2xs hover:opacity-90"
              onClick={() => void handleGenerate()}
            >
              <Sparkles size={13} aria-hidden="true" />
              生成演播剧本
            </button>
          )}
        </div>
      </footer>
    </div>
  )
}
