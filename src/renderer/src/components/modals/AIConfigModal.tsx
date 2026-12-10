import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
  XCircle
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AIConfigSaveInput, AITestConnectionResult } from '../../../../shared/ipc-channels'
import { DEFAULT_REDACTION_KEYWORDS } from '../../../../shared/redactor'
import { useUiStore } from '../../store/uiStore'
import { Select } from '../ui/Select'

type ProviderPresetId = 'deepseek' | 'ollama' | 'custom'

const DEEPSEEK_MODELS = [
  { id: 'deepseek-chat', label: 'deepseek-chat（V3 极速规划）' },
  { id: 'deepseek-reasoner', label: 'deepseek-reasoner（R1 深度架构叙事）' }
] as const

function detectPreset(baseUrl: string): ProviderPresetId {
  const lower = baseUrl.toLowerCase()
  if (lower.includes('api.deepseek.com')) return 'deepseek'
  if (lower.includes('11434')) return 'ollama'
  return 'custom'
}

export function AIConfigModal(): React.JSX.Element | null {
  const open = useUiStore((state) => state.aiConfigModalOpen)
  const closeModal = useUiStore((state) => state.closeAIConfigModal)
  const showToast = useUiStore((state) => state.showToast)

  if (!open) return null
  return <AIConfigModalContent closeModal={closeModal} showToast={showToast} />
}

function AIConfigModalContent({
  closeModal,
  showToast
}: {
  closeModal: () => void
  showToast: (message: string) => void
}): React.JSX.Element {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [enabled, setEnabled] = useState(true)
  const [baseUrl, setBaseUrl] = useState('https://api.deepseek.com')
  const [model, setModel] = useState('deepseek-chat')
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [showKeyText, setShowKeyText] = useState(false)
  const [hasSavedKey, setHasSavedKey] = useState(false)
  const [maskedKey, setMaskedKey] = useState('')
  const [clearSavedKey, setClearSavedKey] = useState(false)
  const [encryptionAvailable, setEncryptionAvailable] = useState(true)
  const [enableAutoRedaction, setEnableAutoRedaction] = useState(true)
  const [customKeywords, setCustomKeywords] = useState<string[]>([])
  const [keywordDraft, setKeywordDraft] = useState('')
  const [testResult, setTestResult] = useState<AITestConnectionResult | null>(null)

  useEffect(() => {
    let active = true
    void window.archAPI.ai
      .getConfig()
      .then((cfg) => {
        if (!active) return
        setEnabled(cfg.enabled)
        setBaseUrl(cfg.baseUrl)
        setModel(cfg.model)
        setHasSavedKey(cfg.hasApiKey)
        setMaskedKey(cfg.maskedApiKey)
        setEncryptionAvailable(cfg.encryptionAvailable)
        setEnableAutoRedaction(cfg.enableAutoRedaction)
        setCustomKeywords(cfg.customRedactionKeywords)
      })
      .catch((err) => {
        if (!active) return
        showToast(err instanceof Error ? err.message : '读取 AI 配置失败')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [showToast])

  const activePreset = detectPreset(baseUrl)

  const applyPreset = (preset: ProviderPresetId): void => {
    setTestResult(null)
    if (preset === 'deepseek') {
      setBaseUrl('https://api.deepseek.com')
      if (!model.startsWith('deepseek-')) {
        setModel('deepseek-chat')
      }
    } else if (preset === 'ollama') {
      setBaseUrl('http://127.0.0.1:11434/v1')
      if (model.startsWith('deepseek-')) {
        setModel('qwen2.5:14b')
      }
    } else if (activePreset !== 'custom') {
      setBaseUrl('https://')
    }
  }

  const addKeyword = (): void => {
    const trimmed = keywordDraft.trim()
    if (!trimmed) return
    if (!customKeywords.includes(trimmed)) {
      setCustomKeywords((prev) => [...prev, trimmed])
    }
    setKeywordDraft('')
  }

  const buildInput = (): AIConfigSaveInput => ({
    enabled,
    baseUrl: baseUrl.trim() || 'https://api.deepseek.com',
    model: model.trim() || 'deepseek-chat',
    apiKey: apiKeyInput.trim() || undefined,
    clearApiKey: clearSavedKey && !apiKeyInput.trim(),
    enableAutoRedaction,
    customRedactionKeywords: customKeywords
  })

  const handleTest = async (): Promise<void> => {
    setTesting(true)
    setTestResult(null)
    try {
      const result = await window.archAPI.ai.testConnection(buildInput())
      setTestResult(result)
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : '测试连接时出现未知错误'
      })
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    try {
      const saved = await window.archAPI.ai.saveConfig(buildInput())
      setHasSavedKey(saved.hasApiKey)
      setMaskedKey(saved.maskedApiKey)
      setApiKeyInput('')
      setClearSavedKey(false)
      closeModal()
      showToast('AI 导演配置已加密保存')
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存配置失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI 导演服务配置"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/35 p-4"
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-md bg-accent-soft text-accent">
              <Sparkles size={15} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold">AI 导演与安全脱敏配置</h2>
              <p className="text-[11px] text-muted">
                原生适配 DeepSeek 双模型，同时支持内网 Ollama / OpenAI 兼容服务
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭"
            className="rounded p-1 text-muted hover:bg-workspace hover:text-ink"
            onClick={closeModal}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-5 text-xs">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-muted">
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              正在加载配置...
            </div>
          ) : (
            <>
              <section className="space-y-2">
                <div className="font-medium text-muted">快捷服务商预设</div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'deepseek' as const, title: 'DeepSeek 官方', sub: '推荐 · Chat / R1' },
                    { id: 'ollama' as const, title: '本地 Ollama', sub: '内网零联网运行' },
                    { id: 'custom' as const, title: '自定义兼容接口', sub: 'vLLM / 私有网关' }
                  ].map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                        activePreset === preset.id
                          ? 'border-accent bg-accent-soft/70 text-accent'
                          : 'border-line bg-workspace/50 text-ink hover:border-slate-300'
                      }`}
                    >
                      <span className="font-semibold">{preset.title}</span>
                      <span className="text-[10px] text-muted">{preset.sub}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-3 rounded-lg border border-line bg-workspace/40 p-3.5">
                <label className="flex flex-col gap-1">
                  <span className="font-medium text-muted">API Base URL</span>
                  <input
                    type="text"
                    value={baseUrl}
                    onChange={(e) => {
                      setBaseUrl(e.target.value)
                      setTestResult(null)
                    }}
                    placeholder="https://api.deepseek.com"
                    className="h-8 rounded-md border border-line bg-panel px-2.5 font-mono text-xs"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-muted">默认模型（Model）</span>
                    {activePreset === 'deepseek' ? (
                      <Select
                        ariaLabel="默认模型"
                        value={
                          DEEPSEEK_MODELS.some((m) => m.id === model) ? model : 'deepseek-chat'
                        }
                        onChange={(val) => {
                          setModel(val)
                          setTestResult(null)
                        }}
                        options={DEEPSEEK_MODELS.map((item) => ({
                          value: item.id,
                          label: item.label
                        }))}
                      />
                    ) : (
                      <input
                        type="text"
                        value={model}
                        onChange={(e) => {
                          setModel(e.target.value)
                          setTestResult(null)
                        }}
                        placeholder="qwen2.5:14b"
                        className="h-8 rounded-md border border-line bg-panel px-2.5 font-mono text-xs"
                      />
                    )}
                  </label>

                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-muted">API Key</span>
                      {hasSavedKey && !clearSavedKey && (
                        <button
                          type="button"
                          className="text-[11px] text-rose-600 hover:underline"
                          onClick={() => {
                            setClearSavedKey(true)
                            setApiKeyInput('')
                          }}
                        >
                          清除已存 Key
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="relative min-w-0 flex-1">
                        <KeyRound
                          size={13}
                          className="pointer-events-none absolute left-2.5 top-2.5 text-muted"
                          aria-hidden="true"
                        />
                        <input
                          type={showKeyText ? 'text' : 'password'}
                          value={apiKeyInput}
                          onChange={(e) => {
                            setApiKeyInput(e.target.value)
                            setClearSavedKey(false)
                            setTestResult(null)
                          }}
                          placeholder={
                            hasSavedKey && !clearSavedKey
                              ? `已安全加密保存（${maskedKey}），留空保持不变`
                              : activePreset === 'ollama'
                                ? '本地 Ollama 可留空'
                                : 'sk-...'
                          }
                          className="h-8 w-full rounded-md border border-line bg-panel pl-8 pr-2.5 font-mono text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        className="h-8 shrink-0 rounded-md border border-line bg-panel px-2 text-[11px] text-muted hover:text-ink"
                        onClick={() => setShowKeyText((v) => !v)}
                      >
                        {showKeyText ? '隐藏' : '显示'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>
                    {encryptionAvailable
                      ? 'API Key 使用系统级安全凭证（safeStorage）加密保存于本机'
                      : '当前系统不支持凭证加密，将仅保存在本机应用目录'}
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => setEnabled(e.target.checked)}
                      className="size-3.5 accent-blue-600"
                    />
                    启用 AI 导演功能
                  </label>
                </div>
              </section>

              <section className="space-y-2.5 rounded-lg border border-line bg-workspace/40 p-3.5">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <ShieldCheck
                      size={16}
                      className="mt-0.5 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                    <div>
                      <div className="font-medium text-ink">发送公网前自动脱敏敏感信息</div>
                      <div className="text-[11px] text-muted">
                        自动替换 IPv4/IPv6、*.local/*.internal 内网域名、凭据字段及已锁定敏感属性
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={enableAutoRedaction}
                    onChange={(e) => setEnableAutoRedaction(e.target.checked)}
                    className="size-4 accent-blue-600"
                  />
                </label>

                <div className="space-y-1.5 border-t border-line/70 pt-2.5">
                  <div className="text-[11px] text-muted">
                    内置默认过滤：{DEFAULT_REDACTION_KEYWORDS.slice(0, 8).join('、')} 等{' '}
                    {DEFAULT_REDACTION_KEYWORDS.length} 类字段；可追加团队自定义敏感词：
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={keywordDraft}
                      onChange={(e) => setKeywordDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addKeyword()
                        }
                      }}
                      placeholder="例如：管理口、堡垒机、集群密钥"
                      className="h-7 min-w-0 flex-1 rounded border border-line bg-panel px-2 text-xs"
                    />
                    <button
                      type="button"
                      className="inline-flex h-7 items-center gap-1 rounded border border-line bg-panel px-2.5 text-xs font-medium hover:border-accent hover:text-accent"
                      onClick={addKeyword}
                    >
                      <Plus size={12} aria-hidden="true" />
                      添加
                    </button>
                  </div>

                  {customKeywords.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {customKeywords.map((kw) => (
                        <span
                          key={kw}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-panel px-2 py-0.5 text-[11px] text-ink"
                        >
                          {kw}
                          <button
                            type="button"
                            aria-label={`移除 ${kw}`}
                            className="text-muted hover:text-rose-600"
                            onClick={() =>
                              setCustomKeywords((prev) => prev.filter((item) => item !== kw))
                            }
                          >
                            <X size={11} aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {testResult && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                    testResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-rose-200 bg-rose-50 text-rose-700'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{testResult.message}</span>
                </div>
              )}
            </>
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            disabled={loading || testing || saving}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-panel px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent disabled:opacity-50"
            onClick={() => void handleTest()}
          >
            {testing && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
            测试连接
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="h-8 rounded-md border border-line px-3.5 text-xs font-medium hover:bg-workspace"
              onClick={closeModal}
            >
              取消
            </button>
            <button
              type="button"
              disabled={loading || saving}
              className="h-8 rounded-md bg-accent px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
              onClick={() => void handleSave()}
            >
              {saving ? '正在保存...' : '保存配置'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
