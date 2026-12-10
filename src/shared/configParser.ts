import { nanoid } from 'nanoid'
import {
  inferLayerAndModelFromName,
  parseMermaidToTopology,
  type ParsedTopologyDraft
} from './mermaidCodec'
import type { AssetEntity, DynamicProperty, RelationEntity } from './schema'

export type DetectedConfigFormat = 'docker-compose' | 'kubernetes' | 'nginx' | 'mermaid' | 'unknown'

export function detectConfigFormat(input: string): DetectedConfigFormat {
  const trimmed = input.trim()
  if (!trimmed) return 'unknown'
  if (/^(flowchart|graph)\s+(TD|TB|LR|RL|BT)/im.test(trimmed)) return 'mermaid'
  if (/^\s*services\s*:/m.test(trimmed)) return 'docker-compose'
  if (/^\s*kind\s*:\s*(Deployment|StatefulSet|Service|Ingress|DaemonSet)/m.test(trimmed)) {
    return 'kubernetes'
  }
  if (/\b(upstream|proxy_pass|server\s*\{)/m.test(trimmed)) return 'nginx'
  return 'unknown'
}

function parseDockerCompose(text: string): ParsedTopologyDraft {
  const now = new Date().toISOString()
  const lines = text.split(/\r?\n/)
  let inServices = false
  let serviceIndent = -1
  let currentName: string | null = null
  let currentSubKey: string | null = null

  const services = new Map<string, { image?: string; ports: string[]; dependsOn: string[] }>()

  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue
    const indent = rawLine.search(/\S/)
    const trimmed = rawLine.trim()

    if (indent === 0 && /^services\s*:/.test(trimmed)) {
      inServices = true
      serviceIndent = -1
      continue
    }
    if (indent === 0 && !/^services\s*:/.test(trimmed)) {
      inServices = false
      currentName = null
      continue
    }
    if (!inServices) continue

    if (serviceIndent < 0 || indent === serviceIndent) {
      const svcMatch = trimmed.match(/^([a-zA-Z0-9_.-]+)\s*:$/)
      if (svcMatch) {
        serviceIndent = indent
        currentName = svcMatch[1]
        currentSubKey = null
        if (!services.has(currentName)) {
          services.set(currentName, { ports: [], dependsOn: [] })
        }
        continue
      }
    }

    if (!currentName) continue
    const svc = services.get(currentName)!

    const kvMatch = trimmed.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/)
    if (kvMatch && !trimmed.startsWith('-')) {
      const key = kvMatch[1]
      const val = kvMatch[2].replace(/^["']|["']$/g, '').trim()
      currentSubKey = key
      if (key === 'image' && val) svc.image = val
      continue
    }

    if (trimmed.startsWith('-')) {
      const item = trimmed
        .slice(1)
        .trim()
        .replace(/^["']|["']$/g, '')
      if (currentSubKey === 'ports' && item) svc.ports.push(item)
      if ((currentSubKey === 'depends_on' || currentSubKey === 'links') && item) {
        svc.dependsOn.push(item.split(':')[0].trim())
      }
      continue
    }

    if (currentSubKey === 'depends_on' && kvMatch) {
      svc.dependsOn.push(kvMatch[1])
    }
  }

  const nameToAsset = new Map<string, AssetEntity>()
  const assets: AssetEntity[] = []

  for (const [name, info] of services.entries()) {
    const inferred = inferLayerAndModelFromName(`${name} ${info.image ?? ''}`)
    const props: DynamicProperty[] = []
    if (info.image) props.push({ key: '镜像', value: info.image })
    if (info.ports.length > 0) props.push({ key: '端口映射', value: info.ports.join(', ') })

    const asset: AssetEntity = {
      id: nanoid(),
      name,
      layer: inferred.layer,
      summary: info.image ? `容器镜像 ${info.image}` : 'Docker Compose 服务',
      properties: props,
      visibleKeys: props.slice(0, 2).map((p) => p.key),
      model3dPreset: inferred.model3dPreset,
      createdAt: now,
      updatedAt: now
    }
    nameToAsset.set(name, asset)
    assets.push(asset)
  }

  const relations: RelationEntity[] = []
  for (const [name, info] of services.entries()) {
    const src = nameToAsset.get(name)
    if (!src) continue
    for (const depName of info.dependsOn) {
      const dst = nameToAsset.get(depName)
      if (!dst || dst.id === src.id) continue
      relations.push({
        id: nanoid(),
        sourceAssetId: src.id,
        targetAssetId: dst.id,
        category: dst.layer === 'middleware' ? 'data_flow' : 'dependency',
        direction: 'unidirectional',
        shortLabel: info.ports[0] ? `端口 ${info.ports[0]}` : '依赖',
        properties: [],
        lineStyle: 'dashed'
      })
    }
  }

  return { assets, relations }
}

function parseKubernetesYaml(text: string): ParsedTopologyDraft {
  const now = new Date().toISOString()
  const docs = text.split(/^---\s*$/m)
  const assets: AssetEntity[] = []
  const byName = new Map<string, AssetEntity>()
  const relations: RelationEntity[] = []
  const ingressBackends: Array<{ srcName: string; targetService: string; path: string }> = []

  for (const doc of docs) {
    const kindMatch = doc.match(/^\s*kind\s*:\s*([a-zA-Z0-9_-]+)/m)
    const nameMatch = doc.match(/^\s*name\s*:\s*([a-zA-Z0-9_.-]+)/m)
    if (!kindMatch || !nameMatch) continue
    const kind = kindMatch[1]
    const name = nameMatch[1]

    const inferred = inferLayerAndModelFromName(`${kind} ${name}`)
    const layer =
      kind === 'Ingress'
        ? 'network'
        : kind === 'StatefulSet'
          ? inferred.layer === 'application'
            ? 'middleware'
            : inferred.layer
          : inferred.layer

    const portMatches = Array.from(doc.matchAll(/containerPort\s*:\s*(\d+)|port\s*:\s*(\d+)/g))
      .map((m) => m[1] ?? m[2])
      .filter(Boolean)

    const props: DynamicProperty[] = [{ key: 'K8s 类型', value: kind }]
    if (portMatches.length > 0) {
      props.push({ key: '端口', value: Array.from(new Set(portMatches)).join(', ') })
    }

    if (!byName.has(name)) {
      const asset: AssetEntity = {
        id: nanoid(),
        name,
        layer,
        summary: `Kubernetes ${kind}`,
        properties: props,
        visibleKeys: props.map((p) => p.key),
        model3dPreset: kind === 'Ingress' ? 'load_balancer' : inferred.model3dPreset,
        createdAt: now,
        updatedAt: now
      }
      byName.set(name, asset)
      assets.push(asset)
    }

    if (kind === 'Ingress') {
      const backendMatches = doc.matchAll(/service\s*:\s*\n\s*name\s*:\s*([a-zA-Z0-9_.-]+)/g)
      for (const m of backendMatches) {
        ingressBackends.push({ srcName: name, targetService: m[1], path: 'HTTP 转发' })
      }
    }
  }

  for (const item of ingressBackends) {
    const src = byName.get(item.srcName)
    const dst = byName.get(item.targetService)
    if (!src || !dst) continue
    relations.push({
      id: nanoid(),
      sourceAssetId: src.id,
      targetAssetId: dst.id,
      category: 'network',
      direction: 'unidirectional',
      shortLabel: item.path,
      properties: [],
      lineStyle: 'solid'
    })
  }

  return { assets, relations }
}

function parseNginxConfig(text: string): ParsedTopologyDraft {
  const now = new Date().toISOString()
  const assets: AssetEntity[] = []
  const relations: RelationEntity[] = []

  const gateway: AssetEntity = {
    id: nanoid(),
    name: 'Nginx 反向代理网关',
    layer: 'network',
    summary: '基于 nginx.conf 反向解析生成',
    properties: [{ key: '组件', value: 'Nginx' }],
    visibleKeys: ['组件'],
    model3dPreset: 'load_balancer',
    createdAt: now,
    updatedAt: now
  }
  assets.push(gateway)

  const upstreamMap = new Map<string, string[]>()
  const upstreamRegex = /upstream\s+([a-zA-Z0-9_.-]+)\s*\{([\s\S]*?)\}/g
  for (const match of text.matchAll(upstreamRegex)) {
    const upName = match[1]
    const servers = Array.from(match[2].matchAll(/server\s+([^;]+);/g)).map((m) => m[1].trim())
    upstreamMap.set(upName, servers)
  }

  const proxyTargets = Array.from(text.matchAll(/proxy_pass\s+https?:\/\/([^;/\s]+)/g)).map((m) =>
    m[1].trim()
  )
  const uniqueTargets = Array.from(new Set([...upstreamMap.keys(), ...proxyTargets]))

  for (const target of uniqueTargets) {
    const inferred = inferLayerAndModelFromName(target)
    const endpoints = upstreamMap.get(target)
    const props: DynamicProperty[] = endpoints?.length
      ? [{ key: '上游节点', value: endpoints.join(', ') }]
      : [{ key: '地址', value: target }]

    const asset: AssetEntity = {
      id: nanoid(),
      name: target,
      layer: inferred.layer,
      summary: 'Nginx 代理后端服务',
      properties: props,
      visibleKeys: [props[0].key],
      model3dPreset: inferred.model3dPreset,
      createdAt: now,
      updatedAt: now
    }
    assets.push(asset)
    relations.push({
      id: nanoid(),
      sourceAssetId: gateway.id,
      targetAssetId: asset.id,
      category: 'network',
      direction: 'unidirectional',
      shortLabel: 'proxy_pass',
      properties: [],
      lineStyle: 'solid'
    })
  }

  return { assets, relations }
}

export function parseConfigTextToTopology(
  text: string,
  forcedFormat?: DetectedConfigFormat
): { format: DetectedConfigFormat; draft: ParsedTopologyDraft } {
  const format =
    forcedFormat && forcedFormat !== 'unknown' ? forcedFormat : detectConfigFormat(text)
  if (format === 'mermaid') {
    return { format, draft: parseMermaidToTopology(text) }
  }
  if (format === 'docker-compose') {
    return { format, draft: parseDockerCompose(text) }
  }
  if (format === 'kubernetes') {
    return { format, draft: parseKubernetesYaml(text) }
  }
  if (format === 'nginx') {
    return { format, draft: parseNginxConfig(text) }
  }
  return { format: 'unknown', draft: { assets: [], relations: [] } }
}
