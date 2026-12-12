import { useReactFlow } from '@xyflow/react'
import { FileCode2, Loader2, Settings2, Sparkles, X } from 'lucide-react'
import { nanoid } from 'nanoid'
import { useEffect, useMemo, useRef, useState } from 'react'
import { parseConfigTextToTopology } from '../../../../shared/configParser'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { computeAutoLayout } from '../../utils/autoLayout'

const SAMPLE_PROMPTS = [
  {
    label: '微服务高可用电商',
    text: '构建一个高可用电商微服务架构：包含 WAF 防火墙、Nginx 负载均衡网关、订单服务、商品服务、支付服务、Redis 主从缓存、Kafka 消息队列与 MySQL 主从集群，以及底层三台物理宿主机，并划分 DMZ 与生产核心区。'
  },
  {
    label: 'AI 推理服务平台',
    text: '构建企业级 AI 模型推理平台：API 网关、鉴权服务、推理调度器、vLLM GPU 推理集群、向量数据库、对象存储与监控日志中心。'
  }
]

const SAMPLE_COMPOSE = `services:
  nginx-gateway:
    image: nginx:1.25
    ports:
      - "443:443"
    depends_on:
      - order-service
  order-service:
    image: app/order:v2
    ports:
      - "8080:8080"
    depends_on:
      - redis-cache
      - mysql-primary
  redis-cache:
    image: redis:7-alpine
  mysql-primary:
    image: mysql:8.0`

export function AIArchGeneratorModal(): React.JSX.Element | null {
  const open = useUiStore((state) => state.aiArchModalOpen)
  const initialTab = useUiStore((state) => state.aiArchInitialTab)
  if (!open) return null
  return <AIArchGeneratorModalContent key={initialTab} initialTab={initialTab} />
}

function AIArchGeneratorModalContent({
  initialTab
}: {
  initialTab: 'ai' | 'config'
}): React.JSX.Element {
  const { fitView } = useReactFlow()
  const closeModal = useUiStore((state) => state.closeAIArchModal)
  const openAIConfigModal = useUiStore((state) => state.openAIConfigModal)
  const setRenderMode = useUiStore((state) => state.setRenderMode)
  const showToast = useUiStore((state) => state.showToast)

  const applyGeneratedTopology = useProjectStore((state) => state.applyGeneratedTopology)
  const applyCanvasLayout = useProjectStore((state) => state.applyCanvasLayout)

  const [tab, setTab] = useState<'ai' | 'config'>(initialTab)
  const [aiPrompt, setAiPrompt] = useState(SAMPLE_PROMPTS[0].text)
  const [configText, setConfigText] = useState(SAMPLE_COMPOSE)
  const [insertMode, setInsertMode] = useState<'append' | 'replace'>('append')
  const [generating, setGenerating] = useState(false)
  const [statusText, setStatusText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const requestIdRef = useRef<string | null>(null)

  useEffect(() => {
    const unsubscribe = window.archAPI.ai.onStreamChunk((event) => {
      if (!requestIdRef.current || event.requestId !== requestIdRef.current) return
      if (event.phase === 'status' && event.message) {
        setStatusText(event.message)
      } else if (event.phase === 'content') {
        setStatusText('正在整理架构节点与链路 JSON...')
      }
    })
    return unsubscribe
  }, [])

  const parsedConfig = useMemo(() => parseConfigTextToTopology(configText), [configText])

  const runAutoLayoutAndFit = async (): Promise<void> => {
    const state = useProjectStore.getState()
    const canvas = state.project.canvases[state.activeCanvasId]
    if (!canvas || canvas.nodes.length === 0) return
    const updates = await computeAutoLayout(canvas, state.project.assets)
    applyCanvasLayout(canvas.id, updates)
    setRenderMode('2d')
    window.requestAnimationFrame(() => {
      void fitView({ padding: 0.16, duration: 240 })
    })
  }

  const handleGenerateByAI = async (): Promise<void> => {
    if (!aiPrompt.trim()) {
      setError('请输入想要生成的系统架构描述或业务需求')
      return
    }
    const requestId = nanoid()
    requestIdRef.current = requestId
    setError(null)
    setStatusText('正在连接 AI 架构师...')
    setGenerating(true)

    try {
      const result = await window.archAPI.ai.generateArchitecture({
        requestId,
        prompt: aiPrompt
      })
      applyGeneratedTopology({
        assets: result.assets,
        relations: result.relations,
        annotations: result.annotations,
        executiveOverview: result.executiveOverview,
        drills: result.drills,
        mode: insertMode
      })
      await runAutoLayoutAndFit()
      showToast(`已自动生成 ${result.assets.length} 个资源节点与 ${result.relations.length} 条连线`)
      closeModal()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI 生成架构失败')
    } finally {
      setGenerating(false)
      requestIdRef.current = null
    }
  }

  const handleImportConfig = async (): Promise<void> => {
    if (parsedConfig.draft.assets.length === 0) {
      setError('未能识别出有效的服务或节点，请检查配置格式（支持 Compose / K8s / Nginx / Mermaid）')
      return
    }
    applyGeneratedTopology({
      assets: parsedConfig.draft.assets,
      relations: parsedConfig.draft.relations,
      mode: insertMode
    })
    await runAutoLayoutAndFit()
    showToast(`已从 ${parsedConfig.format} 解析并生成 ${parsedConfig.draft.assets.length} 个节点`)
    closeModal()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI 建图与配置反解"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
    >
      <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-accent" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-ink">智能建图（AI 文生图 / 配置反解）</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-workspace px-2 text-[11px] text-muted hover:border-accent hover:text-accent"
              onClick={openAIConfigModal}
            >
              <Settings2 size={12} aria-hidden="true" />
              AI 配置
            </button>
            <button
              type="button"
              aria-label="关闭"
              disabled={generating}
              className="rounded p-1 text-muted hover:bg-workspace hover:text-ink disabled:opacity-40"
              onClick={closeModal}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="space-y-4 p-5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-line bg-workspace p-0.5">
              <button
                type="button"
                onClick={() => setTab('ai')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium ${
                  tab === 'ai' ? 'bg-panel text-accent shadow-2xs' : 'text-muted hover:text-ink'
                }`}
              >
                <Sparkles size={12} aria-hidden="true" />
                AI 自然语言建图
              </button>
              <button
                type="button"
                onClick={() => setTab('config')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium ${
                  tab === 'config' ? 'bg-panel text-accent shadow-2xs' : 'text-muted hover:text-ink'
                }`}
              >
                <FileCode2 size={12} aria-hidden="true" />
                离线配置 / Mermaid 解析
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-line bg-workspace p-0.5">
              <button
                type="button"
                onClick={() => setInsertMode('append')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  insertMode === 'append'
                    ? 'bg-panel text-ink shadow-2xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                追加到当前画布
              </button>
              <button
                type="button"
                onClick={() => setInsertMode('replace')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  insertMode === 'replace'
                    ? 'bg-panel text-rose-600 shadow-2xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                清空并覆盖
              </button>
            </div>
          </div>

          {tab === 'ai' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {SAMPLE_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={generating}
                    onClick={() => setAiPrompt(item.text)}
                    className="rounded-full border border-line bg-workspace/70 px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
                  >
                    示例：{item.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={6}
                disabled={generating}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="输入系统架构描述，或直接粘贴任意技术文档段落..."
                className="w-full resize-none rounded-lg border border-line bg-panel p-3 text-xs leading-5 text-ink outline-none focus:border-accent"
              />
              {generating && (
                <div className="flex items-center gap-2 rounded-lg border border-accent/30 bg-accent-soft/50 px-3 py-2 text-accent">
                  <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  <span>{statusText}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span>支持纯离线解析：Docker Compose / Kubernetes YAML / Nginx / Mermaid</span>
                <span className="rounded bg-workspace px-2 py-0.5 font-mono text-ink">
                  识别格式：{parsedConfig.format} · {parsedConfig.draft.assets.length} 节点 /{' '}
                  {parsedConfig.draft.relations.length} 连线
                </span>
              </div>
              <textarea
                rows={9}
                value={configText}
                onChange={(e) => setConfigText(e.target.value)}
                placeholder="粘贴 docker-compose.yml、K8s YAML、nginx.conf 或 Mermaid flowchart TD 代码..."
                className="w-full resize-none rounded-lg border border-line bg-workspace/50 p-3 font-mono text-[11.5px] leading-5 text-ink outline-none focus:border-accent"
              />
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
              {error}
            </p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          {generating ? (
            <button
              type="button"
              className="h-8 rounded-md border border-rose-300 px-3.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
              onClick={() => {
                if (requestIdRef.current) {
                  void window.archAPI.ai.cancelGenerate(requestIdRef.current)
                }
              }}
            >
              取消生成
            </button>
          ) : (
            <>
              <button
                type="button"
                className="h-8 rounded-md border border-line px-3.5 text-xs font-medium hover:bg-workspace"
                onClick={closeModal}
              >
                取消
              </button>
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-4 text-xs font-medium text-white hover:opacity-90"
                onClick={() => void (tab === 'ai' ? handleGenerateByAI() : handleImportConfig())}
              >
                <Sparkles size={13} aria-hidden="true" />
                {tab === 'ai' ? 'AI 生成并自动排版' : '解析落图并自动排版'}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
