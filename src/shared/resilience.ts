import type {
  ArchProjectFile,
  ArchitectureVariant,
  RelationEntity,
  ResilienceDrill
} from './schema'

export const DRILL_MITIGATION_MS = 1200
export const DRILL_RESULT_MS = 2800
export const DRILL_SETTLE_MS = 3300
export type DrillPhase = 'impact' | 'mitigation' | 'result'

export function isHaRelation(project: ArchProjectFile, relation: RelationEntity): boolean {
  return (
    relation.tier === 'ha_addon' ||
    project.assets[relation.sourceAssetId]?.tier === 'ha_addon' ||
    project.assets[relation.targetAssetId]?.tier === 'ha_addon'
  )
}

export function findResilienceCanvas(
  project: ArchProjectFile,
  currentCanvasId: string,
  assetIds: string[]
): string {
  const targets = new Set(assetIds)
  let best = currentCanvasId
  let bestCount = 0
  for (const canvas of Object.values(project.canvases)) {
    const count = new Set(
      canvas.nodes.filter((node) => targets.has(node.assetId)).map((node) => node.assetId)
    ).size
    if (count > bestCount || (count === bestCount && canvas.id === currentCanvasId)) {
      best = canvas.id
      bestCount = count
    }
  }
  return best
}

interface DrillVisualState {
  warningAssets: Set<string>
  warningRelations: Set<string>
  assetDepths: Map<string, number>
  relationDepths: Map<string, number>
  backupAssets: Set<string>
  brokenRelations: Set<string>
  rerouteRelations: Set<string>
}

export function describeDrill(
  project: ArchProjectFile,
  canvasId: string,
  drill: ResilienceDrill,
  variant: ArchitectureVariant,
  phase: DrillPhase
): DrillVisualState {
  const basic = variant === 'basic'
  const warningAssets = new Set(
    drill.targetAssetIds.filter((id) => !basic || project.assets[id]?.tier !== 'ha_addon')
  )
  const warningRelations = new Set<string>()
  const assetDepths = new Map<string, number>()
  const relationDepths = new Map<string, number>()
  const mitigation = phase !== 'impact'

  if (basic && mitigation) {
    const outgoing = new Map<string, RelationEntity[]>()
    const append = (id: string, relation: RelationEntity): void => {
      const edges = outgoing.get(id)
      if (edges) edges.push(relation)
      else outgoing.set(id, [relation])
    }

    for (const edge of project.canvases[canvasId]?.edges ?? []) {
      const relation = project.relations[edge.relationId]
      if (!relation || relation.category === 'deployment' || isHaRelation(project, relation))
        continue
      append(relation.sourceAssetId, relation)
      if (relation.direction === 'bidirectional') append(relation.targetAssetId, relation)
    }
    for (const id of warningAssets) {
      for (const relation of outgoing.get(id) ?? []) {
        const nextId =
          relation.sourceAssetId === id ? relation.targetAssetId : relation.sourceAssetId
        const depth = Math.min(6, (assetDepths.get(id) ?? 0) + 1)
        if (!warningRelations.has(relation.id)) relationDepths.set(relation.id, depth)
        if (!warningAssets.has(nextId)) assetDepths.set(nextId, depth)
        warningRelations.add(relation.id)
        warningAssets.add(nextId)
      }
    }
    for (const id of drill.brokenRelationIds ?? []) {
      const relation = project.relations[id]
      if (!relation || isHaRelation(project, relation)) continue
      warningRelations.add(id)
      warningAssets.add(relation.sourceAssetId)
      warningAssets.add(relation.targetAssetId)
    }
  }

  return {
    warningAssets,
    assetDepths,
    relationDepths,
    warningRelations,
    backupAssets: new Set(!basic && mitigation ? drill.failoverAssetIds : undefined),
    brokenRelations: new Set(!basic && mitigation ? drill.brokenRelationIds : undefined),
    rerouteRelations: new Set(!basic && mitigation ? drill.rerouteRelationIds : undefined)
  }
}
