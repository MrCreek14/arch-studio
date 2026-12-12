import { nanoid } from 'nanoid'
import { z } from 'zod'
import type { ExecutiveOverview, ResilienceDrill } from '../../shared/schema'

const text = z.string().trim()
const ids = z.array(text).optional()
const tier = z.enum(['core', 'ha_addon']).optional()

export const assetPresentationFields = {
  businessRole: text.optional(),
  resiliencePromise: text.optional(),
  tier
}
export const relationPresentationFields = {
  flowKind: z.enum(['read', 'write', 'async', 'replication', 'failover', 'security']).optional(),
  tier
}
const outcome = z.object({
  rtoLabel: text,
  businessImpact: text,
  dataLoss: text,
  summary: text
})
export const resilienceFields = {
  executiveOverview: z
    .object({
      headline: text.optional(),
      slaMetrics: z
        .array(z.object({ id: text.optional(), label: text, value: text, linkedAssetIds: ids }))
        .max(4)
    })
    .optional(),
  drills: z
    .array(
      z.object({
        id: text.min(1),
        name: text.min(1),
        kind: z.enum(['node_outage', 'traffic_spike', 'attack_mitigation']),
        targetAssetIds: z.array(text),
        failoverAssetIds: ids,
        brokenRelationIds: ids,
        rerouteRelationIds: ids,
        haOutcome: outcome,
        basicOutcome: outcome
      })
    )
    .max(3)
    .optional()
}

export const RESILIENCE_PROMPT = [
  '稳定性演示的业务字段使用通俗表达，禁止给出价格、报价、预算或成本比例。指标使用明确的演练假设或目标，不声称是已实测指标。',
  'executiveOverview: {headline?: string, slaMetrics: [{id, label, value, linkedAssetIds?: string[]}]}，最多四项恢复、业务连续性或数据安全指标。',
  'drills: [{id, name, kind, targetAssetIds, failoverAssetIds?, brokenRelationIds?, rerouteRelationIds?, haOutcome, basicOutcome}]，生成 2~3 条符合真实拓扑的演练，id 在同次响应内唯一。',
  'kind 只能为 node_outage | traffic_spike | attack_mitigation。每个 outcome 只包含 rtoLabel、businessImpact、dataLoss、summary 四个字符串。两版结论体现实际保护能力差异。',
  '节点可带 businessRole、resiliencePromise、tier，连线可带 flowKind、tier。tier: core | ha_addon，仅额外保护组件标记 ha_addon。flowKind: read | write | async | replication | failover | security。'
].join('\n')

export function resolveAIResilience(
  data: {
    executiveOverview?: z.infer<typeof resilienceFields.executiveOverview>
    drills?: z.infer<typeof resilienceFields.drills>
  },
  assetIds: ReadonlyMap<string, string>,
  relationIds: ReadonlyMap<string, string>
): {
  executiveOverview?: ExecutiveOverview
  drills?: ResilienceDrill[]
  drillIds: Map<string, string>
} {
  const resolveIds = (
    ids: string[] | undefined,
    map: ReadonlyMap<string, string>
  ): string[] | undefined =>
    ids === undefined
      ? undefined
      : [
          ...new Set(
            ids.flatMap((key) => {
              const id = map.get(key)
              return id ? [id] : []
            })
          )
        ]
  const drillIds = new Map<string, string>()
  const drills = data.drills?.flatMap((drill) => {
    const targetAssetIds = resolveIds(drill.targetAssetIds, assetIds) ?? []
    if (!targetAssetIds.length || drillIds.has(drill.id)) return []
    const id = nanoid()
    drillIds.set(drill.id, id)
    return [
      {
        ...drill,
        id,
        targetAssetIds,
        failoverAssetIds: resolveIds(drill.failoverAssetIds, assetIds),
        brokenRelationIds: resolveIds(drill.brokenRelationIds, relationIds),
        rerouteRelationIds: resolveIds(drill.rerouteRelationIds, relationIds)
      }
    ]
  })
  return {
    executiveOverview: data.executiveOverview && {
      headline: data.executiveOverview.headline,
      slaMetrics: data.executiveOverview.slaMetrics.map((metric) => ({
        ...metric,
        id: nanoid(),
        linkedAssetIds: resolveIds(metric.linkedAssetIds, assetIds)
      }))
    },
    drills,
    drillIds
  }
}
