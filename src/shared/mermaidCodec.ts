import { nanoid } from 'nanoid'
import type {
  ArchLayer,
  ArchProjectFile,
  AssetEntity,
  Model3DPreset,
  RelationCategory,
  RelationEntity
} from './schema'

export interface ParsedTopologyDraft {
  assets: AssetEntity[]
  relations: RelationEntity[]
}

const LAYER_GROUP_NAMES: Record<ArchLayer, string> = {
  physical: '物理基础设施',
  network: '网络与安全',
  middleware: '中间件与存储',
  application: '应用与服务',
  code: '代码与模块',
  custom: '自定义分组'
}

function sanitizeMermaidId(raw: string, index: number): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '_')
  if (!cleaned) return `node_${index}`
  return /^[0-9]/.test(cleaned) ? `n_${cleaned}` : cleaned
}

function escapeMermaidLabel(text: string): string {
  return text
    .replaceAll('"', "'")
    .replace(/[\r\n]+/g, ' ')
    .trim()
}

export function exportCanvasToMermaid(project: ArchProjectFile, canvasId: string): string {
  const canvas = project.canvases[canvasId]
  if (!canvas) return 'flowchart TD\n'

  const lines: string[] = ['flowchart TD']
  const viewNodeToMermaidId = new Map<string, string>()
  const byLayer = new Map<ArchLayer, Array<{ mermaidId: string; name: string }>>()

  canvas.nodes.forEach((viewNode, idx) => {
    const asset = project.assets[viewNode.assetId]
    if (!asset) return
    const mermaidId = `${sanitizeMermaidId(asset.id, idx)}_${idx + 1}`
    viewNodeToMermaidId.set(viewNode.id, mermaidId)
    const list = byLayer.get(asset.layer) ?? []
    list.push({ mermaidId, name: asset.name })
    byLayer.set(asset.layer, list)
  })

  for (const [layer, items] of byLayer.entries()) {
    lines.push(`  subgraph ${layer}["${escapeMermaidLabel(LAYER_GROUP_NAMES[layer])}"]`)
    for (const item of items) {
      lines.push(`    ${item.mermaidId}["${escapeMermaidLabel(item.name)}"]`)
    }
    lines.push('  end')
  }

  for (const viewEdge of canvas.edges) {
    const src = viewNodeToMermaidId.get(viewEdge.sourceViewNodeId)
    const dst = viewNodeToMermaidId.get(viewEdge.targetViewNodeId)
    const rel = project.relations[viewEdge.relationId]
    if (!src || !dst || !rel) continue
    const label = rel.shortLabel.trim()
    const arrow = rel.direction === 'bidirectional' ? '<-->' : '-->'
    if (label) {
      lines.push(`  ${src} ${arrow}|"${escapeMermaidLabel(label)}"| ${dst}`)
    } else {
      lines.push(`  ${src} ${arrow} ${dst}`)
    }
  }

  return `${lines.join('\n')}\n`
}

export function inferLayerAndModelFromName(name: string): {
  layer: ArchLayer
  model3dPreset: Model3DPreset
} {
  const lower = name.toLowerCase()
  if (/mysql|postgres|pg|mongo|oracle|sql|tidb|clickhouse|db|数据库/.test(lower)) {
    return { layer: 'middleware', model3dPreset: 'database' }
  }
  if (/redis|memcached|cache|缓存/.test(lower)) {
    return { layer: 'middleware', model3dPreset: 'cache_node' }
  }
  if (/kafka|rabbitmq|rocketmq|mq|nats|消息|队列/.test(lower)) {
    return { layer: 'middleware', model3dPreset: 'message_queue' }
  }
  if (/firewall|waf|防火墙|安全|dmz/.test(lower)) {
    return { layer: 'network', model3dPreset: 'firewall' }
  }
  if (/nginx|haproxy|alb|slb|elb|lb|gateway|ingress|网关|负载/.test(lower)) {
    return { layer: 'network', model3dPreset: 'load_balancer' }
  }
  if (/switch|router|vlan|vpc|交换|路由/.test(lower)) {
    return { layer: 'network', model3dPreset: 'switch_router' }
  }
  if (/rack|机柜|机房/.test(lower)) {
    return { layer: 'physical', model3dPreset: 'server_rack' }
  }
  if (/server|host|vm|node|宿主机|物理机|服务器/.test(lower)) {
    return { layer: 'physical', model3dPreset: 'physical_server' }
  }
  if (/sdk|lib|module|worker|job|cron|模块|脚本/.test(lower)) {
    return { layer: 'code', model3dPreset: 'code_module' }
  }
  return { layer: 'application', model3dPreset: 'service_box' }
}

function parseNodeToken(rawToken: string): { key: string; label?: string } {
  const token = rawToken.trim()
  const bracketMatch = token.match(
    /^([a-zA-Z0-9_-]+)\s*(?:\[\(?["']?(.+?)["']?\)?\]|\(\(?["']?(.+?)["']?\)?\)|\{["']?(.+?)["']?\})$/
  )
  if (bracketMatch) {
    const label = (bracketMatch[2] ?? bracketMatch[3] ?? bracketMatch[4] ?? '').trim()
    return { key: bracketMatch[1], label: label || bracketMatch[1] }
  }
  return { key: token.replace(/["'[\](){}]/g, '').trim() }
}

export function parseMermaidToTopology(text: string): ParsedTopologyDraft {
  const now = new Date().toISOString()
  const lines = text.split(/\r?\n/)
  const nodeMap = new Map<string, AssetEntity>()
  const relations: RelationEntity[] = []
  let currentSubgraphLayer: ArchLayer | null = null

  const ensureAsset = (key: string, explicitLabel?: string): AssetEntity => {
    const cleanKey = key.trim()
    const existing = nodeMap.get(cleanKey)
    if (existing) {
      if (explicitLabel && explicitLabel !== cleanKey && existing.name === cleanKey) {
        existing.name = explicitLabel
      }
      return existing
    }
    const displayName = explicitLabel?.trim() || cleanKey
    const inferred = inferLayerAndModelFromName(displayName)
    const layer = currentSubgraphLayer ?? inferred.layer
    const asset: AssetEntity = {
      id: nanoid(),
      name: displayName,
      layer,
      summary: '',
      properties: [],
      visibleKeys: [],
      model3dPreset: currentSubgraphLayer ? inferred.model3dPreset : inferred.model3dPreset,
      createdAt: now,
      updatedAt: now
    }
    nodeMap.set(cleanKey, asset)
    return asset
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('%%') || /^(flowchart|graph)\s+/i.test(line)) continue

    if (/^subgraph\b/i.test(line)) {
      const subLower = line.toLowerCase()
      if (/physical|物理|机房|宿主机/.test(subLower)) currentSubgraphLayer = 'physical'
      else if (/network|网络|安全|网关/.test(subLower)) currentSubgraphLayer = 'network'
      else if (/middleware|中间件|存储|数据库/.test(subLower)) currentSubgraphLayer = 'middleware'
      else if (/application|应用|服务/.test(subLower)) currentSubgraphLayer = 'application'
      else if (/code|代码|模块/.test(subLower)) currentSubgraphLayer = 'code'
      else currentSubgraphLayer = null
      continue
    }

    if (line === 'end') {
      currentSubgraphLayer = null
      continue
    }

    const edgeMatch = line.match(
      /^(.+?)\s*(<-->|-->|-.->|==>|---)\s*(?:\|["']?([^|]+?)["']?\|\s*)?(.+?)\s*;?$/
    )
    if (edgeMatch) {
      const left = parseNodeToken(edgeMatch[1])
      const op = edgeMatch[2]
      const label = (edgeMatch[3] ?? '').trim()
      const right = parseNodeToken(edgeMatch[4])
      if (left.key && right.key) {
        const srcAsset = ensureAsset(left.key, left.label)
        const dstAsset = ensureAsset(right.key, right.label)
        const category: RelationCategory = /tcp|http|https|443|80|ssh/i.test(label)
          ? 'network'
          : /sql|redis|mq|kafka|同步|写/i.test(label)
            ? 'data_flow'
            : 'rpc_api'
        relations.push({
          id: nanoid(),
          sourceAssetId: srcAsset.id,
          targetAssetId: dstAsset.id,
          category,
          direction: op === '<-->' ? 'bidirectional' : 'unidirectional',
          shortLabel: label || '调用',
          properties: [],
          lineStyle: op === '-.->' ? 'dashed' : 'solid'
        })
      }
      continue
    }

    const soloNode = parseNodeToken(line.replace(/;$/, ''))
    if (soloNode.key && /^[a-zA-Z0-9_-]+$/.test(soloNode.key)) {
      ensureAsset(soloNode.key, soloNode.label)
    }
  }

  return {
    assets: Array.from(nodeMap.values()),
    relations
  }
}
