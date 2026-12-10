import type { ArchProjectFile, RelationEntity } from '../../../shared/schema'

export interface AssetTraceResult {
  highlightedAssetIds: Set<string>
  highlightedRelationIds: Set<string>
}

export function computeAssetTrace(
  project: ArchProjectFile,
  anchorAssetId: string
): AssetTraceResult {
  const highlightedAssetIds = new Set<string>()
  const highlightedRelationIds = new Set<string>()

  if (!project.assets[anchorAssetId]) {
    return { highlightedAssetIds, highlightedRelationIds }
  }

  highlightedAssetIds.add(anchorAssetId)

  const relations = Object.values(project.relations)
  const outgoing = new Map<string, RelationEntity[]>()
  const incoming = new Map<string, RelationEntity[]>()

  for (const rel of relations) {
    const outList = outgoing.get(rel.sourceAssetId) ?? []
    outList.push(rel)
    outgoing.set(rel.sourceAssetId, outList)

    const inList = incoming.get(rel.targetAssetId) ?? []
    inList.push(rel)
    incoming.set(rel.targetAssetId, inList)

    if (rel.direction === 'bidirectional') {
      const revOut = outgoing.get(rel.targetAssetId) ?? []
      revOut.push(rel)
      outgoing.set(rel.targetAssetId, revOut)

      const revIn = incoming.get(rel.sourceAssetId) ?? []
      revIn.push(rel)
      incoming.set(rel.sourceAssetId, revIn)
    }
  }

  // 上游依赖遍历
  const upQueue = [anchorAssetId]
  const upVisited = new Set<string>([anchorAssetId])
  while (upQueue.length > 0) {
    const current = upQueue.shift()!
    for (const rel of incoming.get(current) ?? []) {
      const peerId = rel.sourceAssetId === current ? rel.targetAssetId : rel.sourceAssetId
      highlightedRelationIds.add(rel.id)
      highlightedAssetIds.add(peerId)
      if (!upVisited.has(peerId)) {
        upVisited.add(peerId)
        upQueue.push(peerId)
      }
    }
  }

  // 下游调用遍历
  const downQueue = [anchorAssetId]
  const downVisited = new Set<string>([anchorAssetId])
  while (downQueue.length > 0) {
    const current = downQueue.shift()!
    for (const rel of outgoing.get(current) ?? []) {
      const peerId = rel.targetAssetId === current ? rel.sourceAssetId : rel.targetAssetId
      highlightedRelationIds.add(rel.id)
      highlightedAssetIds.add(peerId)
      if (!downVisited.has(peerId)) {
        downVisited.add(peerId)
        downQueue.push(peerId)
      }
    }
  }

  // 宿主机向上追溯（当前节点及链路上的部署宿主机）
  const hostVisited = new Set<string>()
  let cursor = project.assets[anchorAssetId]?.deployedOnAssetId
  while (cursor && project.assets[cursor] && !hostVisited.has(cursor)) {
    hostVisited.add(cursor)
    highlightedAssetIds.add(cursor)
    cursor = project.assets[cursor].deployedOnAssetId
  }

  // 承载子模块向下包含（当溯源目标为容器/宿主机时）
  const childQueue = [anchorAssetId]
  const childVisited = new Set<string>([anchorAssetId])
  while (childQueue.length > 0) {
    const hostId = childQueue.shift()!
    for (const asset of Object.values(project.assets)) {
      if (asset.deployedOnAssetId === hostId && !childVisited.has(asset.id)) {
        childVisited.add(asset.id)
        highlightedAssetIds.add(asset.id)
        childQueue.push(asset.id)
      }
    }
  }

  return { highlightedAssetIds, highlightedRelationIds }
}
