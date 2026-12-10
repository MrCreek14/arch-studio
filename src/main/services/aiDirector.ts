import type { BrowserWindow } from 'electron'
import { z } from 'zod'
import type {
  AICameraIntent,
  AIDirectorRequest,
  AIStreamChunkEvent,
  RawDirectorScript,
  RawDirectorStep
} from '../../shared/ipc-channels'
import { buildRedactedArchitectureDigest } from '../../shared/redactor'
import type { ArchLayer, ArchProjectFile, PresentationRenderMode } from '../../shared/schema'
import {
  diagnoseHttpFailure,
  getInternalAIConfig,
  isLocalEndpoint,
  resolveChatCompletionsUrl
} from './aiConfigStore'

const activeControllers = new Map<string, AbortController>()

const CameraIntentSchema = z.enum([
  'overview',
  'focus_asset',
  'trace_bounds',
  'layer_focus',
  'sandbox_hero'
])

const RenderModeSchema = z.enum(['2d', '3d-layered', '3d-sandbox'])

const LayerSchema = z.enum(['physical', 'network', 'middleware', 'application', 'code', 'custom'])

const RawStepSchema = z.object({
  title: z.string().trim().min(1).max(60),
  canvasId: z.string().trim().optional().default(''),
  renderMode: RenderModeSchema.optional().default('3d-layered'),
  durationSec: z.coerce.number().min(2).max(45).optional().default(6),
  cameraIntent: CameraIntentSchema.optional().default('overview'),
  targetLayer: LayerSchema.optional(),
  focusedAssetId: z.string().trim().optional(),
  focusedRelationId: z.string().trim().optional(),
  traceHighlightAssetId: z.string().trim().optional(),
  highlightPropertyKeys: z.array(z.string().trim()).max(6).optional(),
  narration: z.string().trim().min(1).max(320)
})

const RawScriptSchema = z.object({
  name: z.string().trim().min(1).max(80).optional().default('AI 架构演播剧本'),
  steps: z.array(RawStepSchema).min(1).max(16)
})

function sendStreamChunk(window: BrowserWindow, event: AIStreamChunkEvent): void {
  if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
    window.webContents.send('ai:streamChunk', event)
  }
}

function buildSystemPrompt(digestText: string): string {
  return [
    '你是一位资深的企业级全栈架构演示导演与架构师，负责为技术负责人、客户高层或评审团队编排清晰、有节奏、具沉浸感的 3D 架构演示剧本。',
    '',
    '下面是一份已经过本地安全脱敏且压缩后的架构工程拓扑摘要（JSON）：',
    '```json',
    digestText,
    '```',
    '',
    '【必须严格遵守的铁律】',
    '1. 绝对不要编造或估算任何 3D 空间坐标（position / target），系统会根据你给出的 cameraIntent 和目标 ID 自动精确计算最佳无遮挡机位。',
    '2. 只能使用摘要中真实存在的 canvasId、assetId、relationId 与资产属性 key；如果找不到对应 ID 就省略该字段，绝不臆造。',
    '3. 鼓励按照“宏观分层总览（3d-layered） → 重点宿主机/沙盘部署（3d-sandbox） → 核心业务链路溯源（trace_bounds） → 重点子画布下钻 → 回归总结”的高级叙事节奏编排 5~10 个步骤。',
    '4. 仅当某个资产确实包含 childCanvasId 时，才可切换到该子画布做内部代码/组件拆解。',
    '5. narration 用作屏幕底部大字幕兼讲稿，要求口语化、专业克制、重点突出（每步 25~70 个中文字符），每步 durationSec 建议 5~9 秒。',
    '6. 只输出一个合法 JSON 对象，不要包含任何多余解释文字。',
    '',
    '【JSON 输出结构】',
    '{',
    '  "name": "简短剧本标题（如：核心交易高可用架构 2 分钟汇报）",',
    '  "steps": [',
    '    {',
    '      "title": "步骤短标题（8字以内）",',
    '      "canvasId": "摘要中真实存在的画布 ID",',
    '      "renderMode": "3d-layered | 3d-sandbox | 2d",',
    '      "durationSec": 6,',
    '      "cameraIntent": "overview | focus_asset | trace_bounds | layer_focus | sandbox_hero",',
    '      "targetLayer": "可选，仅当 cameraIntent=layer_focus 时填写 physical|network|middleware|application|code|custom",',
    '      "focusedAssetId": "可选，聚焦展示右侧属性卡的真实 assetId",',
    '      "focusedRelationId": "可选，聚焦连线详情的真实 relationId",',
    '      "traceHighlightAssetId": "可选，点亮全链路上下游与部署关系的真实 assetId",',
    '      "highlightPropertyKeys": ["可选，资产上重点高亮的属性 key，最多3个"],',
    '      "narration": "演讲字幕与解说词"',
    '    }',
    '  ]',
    '}'
  ].join('\n')
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced && fenced[1]) {
    return fenced[1].trim()
  }
  const firstBrace = trimmed.indexOf('{')
  const lastBrace = trimmed.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1)
  }
  return trimmed
}

function sanitizeSteps(
  project: ArchProjectFile,
  rawSteps: z.infer<typeof RawStepSchema>[]
): RawDirectorStep[] {
  const rootCanvasId = project.rootCanvasId

  return rawSteps.map((raw): RawDirectorStep => {
    const canvas = project.canvases[raw.canvasId]
      ? project.canvases[raw.canvasId]
      : project.canvases[rootCanvasId]
    const canvasId = canvas?.id ?? rootCanvasId
    const assetIdsOnCanvas = new Set(canvas?.nodes.map((n) => n.assetId) ?? [])

    const focusedAssetId =
      raw.focusedAssetId && project.assets[raw.focusedAssetId] ? raw.focusedAssetId : undefined

    const focusedRelationId =
      !focusedAssetId && raw.focusedRelationId && project.relations[raw.focusedRelationId]
        ? raw.focusedRelationId
        : undefined

    const traceHighlightAssetId =
      raw.traceHighlightAssetId && project.assets[raw.traceHighlightAssetId]
        ? raw.traceHighlightAssetId
        : undefined

    const assetProps = focusedAssetId
      ? new Set(project.assets[focusedAssetId].properties.map((p) => p.key))
      : null

    const highlightPropertyKeys =
      assetProps && raw.highlightPropertyKeys
        ? raw.highlightPropertyKeys.filter((k) => assetProps.has(k)).slice(0, 3)
        : undefined

    let renderMode: PresentationRenderMode = raw.renderMode
    let cameraIntent: AICameraIntent = raw.cameraIntent

    if (cameraIntent === 'sandbox_hero') {
      renderMode = '3d-sandbox'
    }
    if (
      cameraIntent === 'focus_asset' &&
      (!focusedAssetId || !assetIdsOnCanvas.has(focusedAssetId))
    ) {
      cameraIntent = 'overview'
    }
    if (cameraIntent === 'trace_bounds' && !traceHighlightAssetId && !focusedAssetId) {
      cameraIntent = 'overview'
    }

    const targetLayer: ArchLayer | undefined =
      cameraIntent === 'layer_focus'
        ? (raw.targetLayer ??
          (focusedAssetId ? project.assets[focusedAssetId]?.layer : 'application'))
        : undefined

    return {
      title: raw.title,
      canvasId,
      renderMode,
      durationSec: Math.round(Math.min(45, Math.max(2, raw.durationSec))),
      cameraIntent,
      targetLayer,
      focusedAssetId,
      focusedRelationId,
      traceHighlightAssetId,
      highlightPropertyKeys: highlightPropertyKeys?.length ? highlightPropertyKeys : undefined,
      narration: raw.narration
    }
  })
}

export function cancelDirectorGeneration(requestId?: string): boolean {
  if (requestId) {
    const controller = activeControllers.get(requestId)
    if (!controller) return false
    controller.abort()
    activeControllers.delete(requestId)
    return true
  }

  let canceledAny = false
  for (const [id, controller] of activeControllers.entries()) {
    controller.abort()
    activeControllers.delete(id)
    canceledAny = true
  }
  return canceledAny
}

export async function generateDirectorScript(
  window: BrowserWindow,
  req: AIDirectorRequest
): Promise<RawDirectorScript> {
  const config = await getInternalAIConfig()
  if (!config.enabled) {
    throw new Error('AI 导演功能当前已停用，请在顶部「AI 配置」中重新启用')
  }

  const model = req.modelOverride?.trim() || config.model
  const endpoint = resolveChatCompletionsUrl(config.baseUrl)
  if (!config.apiKey && !isLocalEndpoint(config.baseUrl)) {
    throw new Error('尚未配置 DeepSeek / AI API Key，请先点击「配置 AI」填入密钥并测试连接')
  }

  const promptText = req.userPrompt.trim() || '请做一份 2 分钟全栈架构总览与核心链路演示汇报'
  const digest = buildRedactedArchitectureDigest(req.project, config)

  // 若同一 requestId 重复发起则先中止旧请求
  cancelDirectorGeneration(req.requestId)
  const controller = new AbortController()
  activeControllers.set(req.requestId, controller)

  const timeoutHandle = setTimeout(() => {
    controller.abort(new Error('AI 响应超时（90 秒）'))
  }, 90000)

  const isReasoner = /reasoner|r1/i.test(model)
  const body: Record<string, unknown> = {
    model,
    stream: true,
    messages: [
      { role: 'system', content: buildSystemPrompt(digest.digestText) },
      { role: 'user', content: `汇报目标与关注重点：${promptText}` }
    ]
  }

  if (!isReasoner) {
    body.temperature = 0.4
    body.response_format = { type: 'json_object' }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  }
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`
  }

  sendStreamChunk(window, {
    requestId: req.requestId,
    phase: 'status',
    message: isReasoner
      ? `正在连接 ${model} 进行深度拓扑推理...`
      : `正在通过 ${model} 快速编排汇报剧本...`
  })

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    })

    if (!response.ok) {
      const errText = await response.text().catch(() => '')
      throw new Error(diagnoseHttpFailure(response.status, errText))
    }

    if (!response.body) {
      throw new Error('模型服务未返回流式数据通道')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let lineBuffer = ''
    let fullContent = ''

    while (true) {
      const { value, done } = await reader.read()
      if (done) break

      lineBuffer += decoder.decode(value, { stream: true })
      const lines = lineBuffer.split(/\r?\n/)
      lineBuffer = lines.pop() ?? ''

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line || !line.startsWith('data:')) continue
        const dataStr = line.slice(5).trim()
        if (!dataStr || dataStr === '[DONE]') continue

        try {
          const parsedChunk = JSON.parse(dataStr) as {
            choices?: Array<{
              delta?: {
                content?: string | null
                reasoning_content?: string | null
              }
            }>
          }
          const delta = parsedChunk.choices?.[0]?.delta
          if (!delta) continue

          if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
            sendStreamChunk(window, {
              requestId: req.requestId,
              phase: 'reasoning',
              delta: delta.reasoning_content
            })
          }

          if (typeof delta.content === 'string' && delta.content.length > 0) {
            fullContent += delta.content
            sendStreamChunk(window, {
              requestId: req.requestId,
              phase: 'content',
              delta: delta.content
            })
          }
        } catch {
          // 忽略非标准心跳包或分片注释行
        }
      }
    }

    if (!fullContent.trim()) {
      throw new Error('模型未输出有效的剧本 JSON 内容，请重试')
    }

    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(extractJsonText(fullContent))
    } catch (cause) {
      throw new Error('AI 返回内容不是标准 JSON 格式，建议重试或切换 deepseek-chat', { cause })
    }

    const validated = RawScriptSchema.safeParse(parsedJson)
    if (!validated.success) {
      throw new Error('AI 返回的剧本结构校验未通过，请重试')
    }

    return {
      name: validated.data.name,
      promptSummary: promptText,
      steps: sanitizeSteps(req.project, validated.data.steps)
    }
  } catch (error) {
    if (controller.signal.aborted) {
      const reason = controller.signal.reason
      if (reason instanceof Error && reason.message) {
        throw reason
      }
      throw new Error('已取消本次 AI 剧本生成', { cause: error })
    }
    throw error
  } finally {
    clearTimeout(timeoutHandle)
    activeControllers.delete(req.requestId)
  }
}
