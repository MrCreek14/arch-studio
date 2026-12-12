import type { AIProviderConfig, ArchProjectFile, DrillOutcome, DynamicProperty } from './schema'

export const DEFAULT_REDACTION_KEYWORDS = [
  '密码',
  '密钥',
  '口令',
  'token',
  'secret',
  'password',
  'passwd',
  'apikey',
  'api_key',
  'access_key',
  'private_key',
  'key',
  '账号',
  '用户名',
  '手机号',
  '电话',
  '邮箱',
  'email',
  'ip',
  '内网',
  '域名',
  'host',
  'hostname',
  'dsn',
  'connection'
] as const

export interface RedactedArchitectureDigest {
  digestText: string
  redactedCount: number
  tokenEstimate: number
}

interface RedactorContext {
  enabled: boolean
  keywords: string[]
  ipMap: Map<string, string>
  ipv6Map: Map<string, string>
  hostMap: Map<string, string>
  emailMap: Map<string, string>
  redactedCount: number
}

const IPV4_REGEX =
  /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\/(?:3[0-2]|[12]?\d))?\b/g

const IPV6_REGEX =
  /(?<!\w)(?:[\da-f]{0,4}:){2,7}(?:\d{1,3}(?:\.\d{1,3}){3}|[\da-f]{0,4})(?:%[\w.-]+)?(?:\/\d{1,3})?(?![\w:])/gi

const INTERNAL_HOST_REGEX =
  /\b(?:[a-zA-Z0-9-]+\.)+(?:local|internal|corp|lan|intranet|private|svc\.cluster\.local)\b/gi

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g

function mapPlaceholder(map: Map<string, string>, raw: string, prefix: string): string {
  const key = raw.trim().toLowerCase()
  const existing = map.get(key)
  if (existing) return existing
  const token = `[${prefix}_${map.size + 1}]`
  map.set(key, token)
  return token
}

function redactInlineText(raw: string, ctx: RedactorContext): string {
  if (!ctx.enabled || !raw) return raw
  let result = raw

  result = result.replace(EMAIL_REGEX, (match) => {
    ctx.redactedCount += 1
    return mapPlaceholder(ctx.emailMap, match, 'EMAIL')
  })

  result = result.replace(IPV6_REGEX, (match) => {
    const address = match.split(/[/%]/, 1)[0]
    if (!URL.canParse(`http://[${address}]`)) return match
    ctx.redactedCount += 1
    return mapPlaceholder(ctx.ipv6Map, match, 'IPv6')
  })

  result = result.replace(IPV4_REGEX, (match) => {
    ctx.redactedCount += 1
    return mapPlaceholder(ctx.ipMap, match, 'IP')
  })

  result = result.replace(INTERNAL_HOST_REGEX, (match) => {
    ctx.redactedCount += 1
    return mapPlaceholder(ctx.hostMap, match, 'HOST')
  })

  return result
}

function isSensitiveKey(key: string, ctx: RedactorContext): boolean {
  const normalized = key.trim().toLowerCase()
  if (!normalized) return false
  return ctx.keywords.some((kw) => normalized.includes(kw))
}

function redactProperties(
  props: DynamicProperty[],
  ctx: RedactorContext
): Array<{ key: string; value: string }> {
  const result: Array<{ key: string; value: string }> = []
  for (const prop of props) {
    const key = prop.key.trim()
    if (!key) continue
    if (ctx.enabled && (prop.sensitive === true || isSensitiveKey(key, ctx))) {
      if (prop.value.trim()) {
        ctx.redactedCount += 1
      }
      result.push({
        key,
        value: prop.value.trim() ? '[REDACTED_FIELD]' : ''
      })
      continue
    }
    result.push({
      key,
      value: redactInlineText(prop.value, ctx)
    })
  }
  return result
}

export function buildRedactedArchitectureDigest(
  project: ArchProjectFile,
  config: Pick<AIProviderConfig, 'enableAutoRedaction' | 'customRedactionKeywords'>
): RedactedArchitectureDigest {
  const keywords = Array.from(
    new Set(
      [...DEFAULT_REDACTION_KEYWORDS, ...(config.customRedactionKeywords ?? [])]
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
    )
  )

  const ctx: RedactorContext = {
    enabled: config.enableAutoRedaction,
    keywords,
    ipMap: new Map(),
    ipv6Map: new Map(),
    hostMap: new Map(),
    emailMap: new Map(),
    redactedCount: 0
  }

  const canvases = Object.values(project.canvases).map((canvas) => {
    const assetIds = Array.from(new Set(canvas.nodes.map((node) => node.assetId)))
    const entry: Record<string, unknown> = {
      id: canvas.id,
      name: redactInlineText(canvas.name, ctx),
      assetIds
    }
    if (canvas.parentAssetId) {
      entry.parentAssetId = canvas.parentAssetId
    }
    return entry
  })

  const assets = Object.values(project.assets).map((asset) => {
    const entry: Record<string, unknown> = {
      id: asset.id,
      name: redactInlineText(asset.name, ctx),
      layer: asset.layer
    }
    if (asset.businessRole) entry.businessRole = redactInlineText(asset.businessRole, ctx)
    if (asset.resiliencePromise)
      entry.resiliencePromise = redactInlineText(asset.resiliencePromise, ctx)
    if (asset.tier) entry.tier = asset.tier
    if (asset.summary.trim()) {
      entry.summary = redactInlineText(asset.summary.trim(), ctx)
    }
    if (asset.isContainer) {
      entry.isContainer = true
    }
    if (asset.deployedOnAssetId) {
      entry.deployedOnAssetId = asset.deployedOnAssetId
    }
    if (asset.childCanvasId) {
      entry.childCanvasId = asset.childCanvasId
    }
    const props = redactProperties(asset.properties, ctx)
    if (props.length > 0) {
      entry.properties = props
    }
    return entry
  })

  const relations = Object.values(project.relations).map((rel) => {
    const entry: Record<string, unknown> = {
      id: rel.id,
      sourceAssetId: rel.sourceAssetId,
      targetAssetId: rel.targetAssetId,
      category: rel.category,
      direction: rel.direction
    }
    if (rel.flowKind) entry.flowKind = rel.flowKind
    if (rel.tier) entry.tier = rel.tier
    if (rel.shortLabel.trim()) {
      entry.shortLabel = redactInlineText(rel.shortLabel.trim(), ctx)
    }
    const props = redactProperties(rel.properties, ctx)
    if (props.length > 0) {
      entry.properties = props
    }
    return entry
  })

  const digestObj: Record<string, unknown> = {
    projectName: redactInlineText(project.name, ctx),
    rootCanvasId: project.rootCanvasId,
    canvases,
    assets,
    relations
  }
  if (project.description?.trim()) {
    digestObj.description = redactInlineText(project.description.trim(), ctx)
  }

  if (project.drills?.length) {
    digestObj.drills = project.drills.map((drill) => ({
      id: drill.id,
      name: redactInlineText(drill.name, ctx),
      kind: drill.kind,
      targetAssetIds: drill.targetAssetIds,
      failoverAssetIds: drill.failoverAssetIds,
      brokenRelationIds: drill.brokenRelationIds,
      rerouteRelationIds: drill.rerouteRelationIds
    }))
  }

  const digestText = JSON.stringify(digestObj, null, 2)
  const tokenEstimate = Math.max(1, Math.ceil(digestText.length / 2.2))

  return {
    digestText,
    redactedCount: ctx.redactedCount,
    tokenEstimate
  }
}

/**
 * 面向外发交付（HTML / PDF）的敏感字段脱敏清洗：
 * 隐藏或脱敏标记为 sensitive 的属性与内网 IP/凭据字段，返回深拷贝工程对象。
 */
export function sanitizeProjectForDelivery(project: ArchProjectFile): ArchProjectFile {
  const keywords = DEFAULT_REDACTION_KEYWORDS.map((k) => k.toLowerCase())
  const ctx: RedactorContext = {
    enabled: true,
    keywords,
    ipMap: new Map(),
    ipv6Map: new Map(),
    hostMap: new Map(),
    emailMap: new Map(),
    redactedCount: 0
  }

  const sanitizeProps = (props: DynamicProperty[]): DynamicProperty[] =>
    props
      .filter((prop) => {
        const key = prop.key.trim()
        if (!key) return false
        return prop.sensitive !== true && !isSensitiveKey(key, ctx)
      })
      .map((prop) => ({
        key: prop.key,
        value: redactInlineText(prop.value, ctx)
      }))

  const nextAssets: ArchProjectFile['assets'] = {}
  for (const [id, asset] of Object.entries(project.assets)) {
    const cleanProps = sanitizeProps(asset.properties)
    const allowedKeys = new Set(cleanProps.map((p) => p.key))
    nextAssets[id] = {
      ...asset,
      name: redactInlineText(asset.name, ctx),
      summary: redactInlineText(asset.summary, ctx),
      businessSummary: asset.businessSummary
        ? redactInlineText(asset.businessSummary, ctx)
        : undefined,
      businessRole: asset.businessRole && redactInlineText(asset.businessRole, ctx),
      resiliencePromise: asset.resiliencePromise && redactInlineText(asset.resiliencePromise, ctx),
      properties: cleanProps,
      visibleKeys: asset.visibleKeys.filter((k) => allowedKeys.has(k))
    }
  }

  const nextRelations: ArchProjectFile['relations'] = {}
  for (const [id, rel] of Object.entries(project.relations)) {
    nextRelations[id] = {
      ...rel,
      shortLabel: redactInlineText(rel.shortLabel, ctx),
      businessSummary: rel.businessSummary ? redactInlineText(rel.businessSummary, ctx) : undefined,
      properties: sanitizeProps(rel.properties)
    }
  }

  const overview = project.executiveOverview
  const redactOutcome = (outcome: DrillOutcome): DrillOutcome => ({
    rtoLabel: redactInlineText(outcome.rtoLabel, ctx),
    businessImpact: redactInlineText(outcome.businessImpact, ctx),
    dataLoss: redactInlineText(outcome.dataLoss, ctx),
    summary: redactInlineText(outcome.summary, ctx)
  })

  return {
    ...project,
    executiveOverview: overview && {
      headline: overview.headline && redactInlineText(overview.headline, ctx),
      slaMetrics: overview.slaMetrics.map((metric) => ({
        ...metric,
        label: redactInlineText(metric.label, ctx),
        value: redactInlineText(metric.value, ctx)
      }))
    },
    drills: project.drills?.map((drill) => ({
      ...drill,
      name: redactInlineText(drill.name, ctx),
      basicOutcome: redactOutcome(drill.basicOutcome),
      haOutcome: redactOutcome(drill.haOutcome)
    })),
    assets: nextAssets,
    relations: nextRelations
  }
}
