import { app, safeStorage } from 'electron'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  AIConfigSaveInput,
  AITestConnectionResult,
  SafeAIProviderConfig
} from '../../shared/ipc-channels'
import type { AIProviderConfig } from '../../shared/schema'

interface PersistedAIConfig {
  enabled: boolean
  baseUrl: string
  model: string
  enableAutoRedaction: boolean
  customRedactionKeywords: string[]
  encryptedApiKey?: string
  plainApiKey?: string
}

const DEFAULT_AI_CONFIG: AIProviderConfig = {
  enabled: true,
  baseUrl: 'https://api.deepseek.com',
  apiKey: '',
  model: 'deepseek-chat',
  enableAutoRedaction: true,
  customRedactionKeywords: []
}

function getConfigPath(): string {
  return join(app.getPath('userData'), 'ai-config.json')
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim()
  if (!trimmed) return ''
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}****`
  return `${trimmed.slice(0, 3)}****${trimmed.slice(-4)}`
}

export function resolveChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (!trimmed) {
    throw new Error('请先填写模型服务 Base URL')
  }
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed
  }
  if (/\/v1$/i.test(trimmed)) {
    return `${trimmed}/chat/completions`
  }
  return `${trimmed}/v1/chat/completions`
}

export function isLocalEndpoint(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl)
    return (
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '::1'
    )
  } catch {
    return false
  }
}

function sanitizeKeywords(keywords: unknown): string[] {
  if (!Array.isArray(keywords)) return []
  return Array.from(
    new Set(keywords.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean))
  )
}

function decryptStoredKey(raw: PersistedAIConfig): string {
  if (raw.encryptedApiKey) {
    try {
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(Buffer.from(raw.encryptedApiKey, 'base64'))
      }
    } catch {
      // 安全存储解密失败时继续检查回退字段
    }
  }
  return typeof raw.plainApiKey === 'string' ? raw.plainApiKey : ''
}

export async function getInternalAIConfig(): Promise<AIProviderConfig> {
  const filePath = getConfigPath()
  try {
    const content = await readFile(filePath, 'utf8')
    const parsed = JSON.parse(content) as Partial<PersistedAIConfig>
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_AI_CONFIG.enabled,
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim()
          : DEFAULT_AI_CONFIG.baseUrl,
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : DEFAULT_AI_CONFIG.model,
      enableAutoRedaction:
        typeof parsed.enableAutoRedaction === 'boolean'
          ? parsed.enableAutoRedaction
          : DEFAULT_AI_CONFIG.enableAutoRedaction,
      customRedactionKeywords: sanitizeKeywords(parsed.customRedactionKeywords),
      apiKey: decryptStoredKey(parsed as PersistedAIConfig)
    }
  } catch {
    return { ...DEFAULT_AI_CONFIG }
  }
}

function toSafeConfig(config: AIProviderConfig): SafeAIProviderConfig {
  return {
    enabled: config.enabled,
    baseUrl: config.baseUrl,
    model: config.model,
    enableAutoRedaction: config.enableAutoRedaction,
    customRedactionKeywords: config.customRedactionKeywords,
    hasApiKey: Boolean(config.apiKey.trim()),
    maskedApiKey: maskApiKey(config.apiKey),
    encryptionAvailable: safeStorage.isEncryptionAvailable()
  }
}

export async function getSafeAIConfig(): Promise<SafeAIProviderConfig> {
  const config = await getInternalAIConfig()
  return toSafeConfig(config)
}

export async function saveAIConfig(input: AIConfigSaveInput): Promise<SafeAIProviderConfig> {
  const existing = await getInternalAIConfig()
  let nextApiKey = existing.apiKey
  if (input.clearApiKey) {
    nextApiKey = ''
  } else if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    nextApiKey = input.apiKey.trim()
  }

  const nextConfig: AIProviderConfig = {
    enabled: Boolean(input.enabled),
    baseUrl: input.baseUrl.trim() || DEFAULT_AI_CONFIG.baseUrl,
    model: input.model.trim() || DEFAULT_AI_CONFIG.model,
    enableAutoRedaction: Boolean(input.enableAutoRedaction),
    customRedactionKeywords: sanitizeKeywords(input.customRedactionKeywords),
    apiKey: nextApiKey
  }

  const persisted: PersistedAIConfig = {
    enabled: nextConfig.enabled,
    baseUrl: nextConfig.baseUrl,
    model: nextConfig.model,
    enableAutoRedaction: nextConfig.enableAutoRedaction,
    customRedactionKeywords: nextConfig.customRedactionKeywords
  }

  if (nextConfig.apiKey) {
    if (safeStorage.isEncryptionAvailable()) {
      persisted.encryptedApiKey = safeStorage.encryptString(nextConfig.apiKey).toString('base64')
    } else {
      persisted.plainApiKey = nextConfig.apiKey
    }
  }

  const filePath = getConfigPath()
  await mkdir(dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.tmp`
  try {
    await writeFile(tempPath, JSON.stringify(persisted, null, 2), 'utf8')
    await rename(tempPath, filePath)
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw error
  }

  return toSafeConfig(nextConfig)
}

export function diagnoseHttpFailure(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase()
  if (status === 401 || lower.includes('authentication') || lower.includes('invalid api key')) {
    return 'API Key 无效或已过期，请检查 Key 是否粘贴完整'
  }
  if (status === 402 || lower.includes('insufficient balance') || lower.includes('balance')) {
    return 'DeepSeek 账户余额不足，请前往平台充值后重试'
  }
  if (status === 404) {
    return '接口地址或模型名称不存在（HTTP 404），请检查 Base URL 与 Model'
  }
  if (status === 429 || lower.includes('rate limit')) {
    return '请求过于频繁或触发限流（HTTP 429），请稍后再试'
  }
  if (status >= 500) {
    return `模型服务暂时不可用（HTTP ${status}），请稍后重试`
  }
  return `请求失败（HTTP ${status}）：${bodyText.slice(0, 140) || '未知错误'}`
}

export async function testAIConnection(
  override?: AIConfigSaveInput
): Promise<AITestConnectionResult> {
  const stored = await getInternalAIConfig()
  const baseUrl = (override?.baseUrl ?? stored.baseUrl).trim()
  const model = (override?.model ?? stored.model).trim()
  const apiKey = override?.clearApiKey
    ? ''
    : typeof override?.apiKey === 'string' && override.apiKey.trim()
      ? override.apiKey.trim()
      : stored.apiKey

  let endpoint: string
  try {
    endpoint = resolveChatCompletionsUrl(baseUrl)
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Base URL 格式无效'
    }
  }

  if (!apiKey && !isLocalEndpoint(baseUrl)) {
    return {
      ok: false,
      message: '请先输入 API Key（本地 Ollama 无需 Key）'
    }
  }

  const isReasoner = /reasoner|r1/i.test(model)
  const payload: Record<string, unknown> = {
    model,
    messages: [{ role: 'user', content: 'ping' }],
    max_tokens: isReasoner ? 32 : 4,
    stream: false
  }
  if (!isReasoner) {
    payload.temperature = 0
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  }
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`
  }

  const startedAt = Date.now()
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    })

    const latencyMs = Date.now() - startedAt
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      return {
        ok: false,
        latencyMs,
        message: diagnoseHttpFailure(response.status, text)
      }
    }

    return {
      ok: true,
      latencyMs,
      message: `连接成功（模型：${model}，耗时 ${latencyMs} ms）`
    }
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return {
        ok: false,
        message: '连接超时（15 秒未响应），请检查网络、代理或服务地址是否可达'
      }
    }
    return {
      ok: false,
      message: `无法连接模型服务：${error instanceof Error ? error.message : '网络异常'}`
    }
  }
}
