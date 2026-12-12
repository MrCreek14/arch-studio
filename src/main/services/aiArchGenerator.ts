import type { BrowserWindow } from 'electron'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import type {
  AIArchGenerateRequest,
  AIArchGenerateResult,
  AIStreamChunkEvent
} from '../../shared/ipc-channels'
import type {
  ArchLayer,
  AssetEntity,
  CanvasAnnotation,
  Model3DPreset,
  RelationCategory,
  RelationEntity
} from '../../shared/schema'
import {
  diagnoseHttpFailure,
  getInternalAIConfig,
  isLocalEndpoint,
  resolveChatCompletionsUrl
} from './aiConfigStore'

import {
  assetPresentationFields,
  relationPresentationFields,
  resilienceFields,
  RESILIENCE_PROMPT,
  resolveAIResilience
} from './aiResilience'

const activeControllers = new Map<string, AbortController>()

export function cancelArchGeneration(requestId?: string): boolean {
  if (!requestId) {
    for (const ctrl of activeControllers.values()) ctrl.abort('cancelled')
    activeControllers.clear()
    return true
  }
  const ctrl = activeControllers.get(requestId)
  if (!ctrl) return false
  ctrl.abort('cancelled')
  activeControllers.delete(requestId)
  return true
}

const LayerSchema = z.enum(['physical', 'network', 'middleware', 'application', 'code', 'custom'])
const RelationCatSchema = z.enum(['network', 'rpc_api', 'data_flow', 'deployment', 'dependency'])

const RawAssetSchema = z.object({
  ...assetPresentationFields,
  key: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  layer: LayerSchema.optional().default('application'),
  summary: z.string().trim().max(160).optional().default(''),
  properties: z
    .array(z.object({ key: z.string().trim().min(1), value: z.string().trim() }))
    .max(6)
    .optional()
    .default([])
})

const RawRelationSchema = z.object({
  ...relationPresentationFields,
  key: z.string().trim().optional(),
  from: z.string().trim().min(1),
  to: z.string().trim().min(1),
  category: RelationCatSchema.optional().default('rpc_api'),
  direction: z.enum(['unidirectional', 'bidirectional']).optional().default('unidirectional'),
  shortLabel: z.string().trim().max(32).optional().default('调用')
})

const RawZoneSchema = z.object({
  title: z.string().trim().min(1).max(50),
  color: z.string().trim().optional()
})

const RawArchSchema = z.object({
  ...resilienceFields,
  assets: z.array(RawAssetSchema).min(1).max(36),
  relations: z.array(RawRelationSchema).max(60).optional().default([]),
  zones: z.array(RawZoneSchema).max(6).optional().default([])
})

const LAYER_DEFAULT_MODEL: Record<ArchLayer, Model3DPreset> = {
  physical: 'physical_server',
  network: 'switch_router',
  middleware: 'database',
  application: 'service_box',
  code: 'code_module',
  custom: 'service_box'
}

function sendStreamChunk(window: BrowserWindow, event: AIStreamChunkEvent): void {
  if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
    window.webContents.send('ai:streamChunk', event)
  }
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced && fenced[1]) return fenced[1].trim()
  const firstBrace = trimmed.indexOf('{')
  const lastBrace = trimmed.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1)
  }
  return trimmed
}

function buildArchGenSystemPrompt(): string {
  return [
    '你是一位资深的企业级全栈系统架构师，需要根据用户的自然语言需求或粘贴的配置文件，生成结构清晰、分层合理的全栈系统架构拓扑 JSON。',
    '',
    '【必须严格遵守的规则】',
    '1. layer 只能取 physical | network | middleware | application | code | custom。',
    '2. category 只能取 network | rpc_api | data_flow | deployment | dependency。',
    '3. 每个 asset 需要唯一的短 key（如 gw, api, redis, mysql），relations 的 from/to 必须引用真实存在的 key。',
    '4. properties 最多 3 条关键参数（如 端口、规格、高可用模式），避免编造真实敏感密码。',
    '5. 只输出一个合法 JSON 对象，不要包含任何多余文字。',
    '6. 仅当需求包含业务稳定性汇报或容灾演练时，追加如下字段。给每条连线唯一 key，引用节点/连线时使用生成的 asset.key / relation.key。',
    RESILIENCE_PROMPT,
    '',
    '【JSON 结构】',
    '{',
    '  "assets": [{ "key": "gw", "name": "安全网关", "layer": "network", "summary": "统一流量入口", "properties": [{ "key": "端口", "value": "443" }] }],',
    '  "relations": [{ "from": "gw", "to": "api", "category": "network", "direction": "unidirectional", "shortLabel": "HTTPS :443" }],',
    '  "zones": [{ "title": "生产核心区 VPC" }]',
    '}'
  ].join('\n')
}

export async function generateArchitectureTopology(
  window: BrowserWindow,
  req: AIArchGenerateRequest
): Promise<AIArchGenerateResult> {
  const config = await getInternalAIConfig()
  if (!config.enabled) {
    throw new Error('AI 功能当前已关闭，请先在右上角「设置 → AI 模型与脱敏配置」中启用')
  }
  if (!isLocalEndpoint(config.baseUrl) && !config.apiKey.trim()) {
    throw new Error('尚未配置 API Key，请先在右上角「设置 → AI 模型与脱敏配置」中填写')
  }

  const endpoint = resolveChatCompletionsUrl(config.baseUrl)
  const model = (req.modelOverride ?? config.model).trim() || 'deepseek-chat'
  const controller = new AbortController()
  activeControllers.set(req.requestId, controller)
  const timeoutId = setTimeout(() => controller.abort('timeout'), 120_000)

  try {
    sendStreamChunk(window, {
      requestId: req.requestId,
      phase: 'status',
      message: `正在调用 ${model} 构思架构拓扑...`
    })

    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`
    }

    const body: Record<string, unknown> = {
      model,
      stream: true,
      messages: [
        { role: 'system', content: buildArchGenSystemPrompt() },
        { role: 'user', content: req.prompt.trim() }
      ]
    }
    if (model !== 'deepseek-reasoner') {
      body.temperature = 0.25
    }
    if (endpoint.includes('deepseek.com') && model !== 'deepseek-reasoner') {
      body.response_format = { type: 'json_object' }
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    })
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new Error(diagnoseHttpFailure(response.status, text))
    }
    if (!response.body) throw new Error('模型未返回流式响应体')

    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    let contentText = ''

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payloadText = trimmed.slice(5).trim()
        if (!payloadText || payloadText === '[DONE]') continue

        let chunkObj: {
          choices?: Array<{ delta?: { content?: string; reasoning_content?: string } }>
        }
        try {
          chunkObj = JSON.parse(payloadText) as typeof chunkObj
        } catch {
          continue
        }
        const delta = chunkObj.choices?.[0]?.delta
        if (!delta) continue
        if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
          sendStreamChunk(window, {
            requestId: req.requestId,
            phase: 'reasoning',
            delta: delta.reasoning_content
          })
        }
        if (typeof delta.content === 'string' && delta.content) {
          contentText += delta.content
          sendStreamChunk(window, {
            requestId: req.requestId,
            phase: 'content',
            delta: delta.content
          })
        }
      }
    }

    const parsedJson = JSON.parse(extractJsonText(contentText)) as unknown
    const validated = RawArchSchema.safeParse(parsedJson)
    if (!validated.success) {
      throw new Error('模型返回的架构 JSON 结构未通过校验，请重试')
    }

    const now = new Date().toISOString()
    const keyToAsset = new Map<string, AssetEntity>()
    const assets: AssetEntity[] = []

    for (const raw of validated.data.assets) {
      if (keyToAsset.has(raw.key)) continue
      const asset: AssetEntity = {
        id: nanoid(),
        name: raw.name,
        layer: raw.layer,
        summary: raw.summary,
        businessRole: raw.businessRole,
        resiliencePromise: raw.resiliencePromise,
        tier: raw.tier,
        properties: raw.properties,
        visibleKeys: raw.properties.slice(0, 3).map((p) => p.key),
        model3dPreset: LAYER_DEFAULT_MODEL[raw.layer],
        createdAt: now,
        updatedAt: now
      }
      keyToAsset.set(raw.key, asset)
      assets.push(asset)
    }

    const relations: RelationEntity[] = []
    const relationIds = new Map<string, string>()
    for (const rawRel of validated.data.relations) {
      const src = keyToAsset.get(rawRel.from)
      const dst = keyToAsset.get(rawRel.to)
      if (!src || !dst || src.id === dst.id) continue
      const category: RelationCategory = rawRel.category
      const id = nanoid()
      if (rawRel.key && !relationIds.has(rawRel.key)) relationIds.set(rawRel.key, id)
      relations.push({
        id,
        sourceAssetId: src.id,
        targetAssetId: dst.id,
        category,
        direction: rawRel.direction,
        shortLabel: rawRel.shortLabel,
        flowKind: rawRel.flowKind,
        tier: rawRel.tier,
        properties: [],
        lineStyle: category === 'data_flow' || category === 'dependency' ? 'dashed' : 'solid'
      })
    }

    const annotations: CanvasAnnotation[] = validated.data.zones.map((zItem, idx) => ({
      id: nanoid(),
      kind: 'zone',
      title: zItem.title,
      position: { x: 40 + idx * 520, y: 40 },
      size: { width: 480, height: 340 },
      color: zItem.color || '#2563eb'
    }))

    const assetIds = new Map([...keyToAsset].map(([key, asset]) => [key, asset.id]))
    const { executiveOverview, drills } = resolveAIResilience(validated.data, assetIds, relationIds)
    return { assets, relations, annotations, executiveOverview, drills }
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error('已取消或超时，请稍后重试', { cause: err })
    }
    throw err
  } finally {
    clearTimeout(timeoutId)
    activeControllers.delete(req.requestId)
  }
}
