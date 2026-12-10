import type { ArchProjectFile, AssetEntity } from '../../../shared/schema'

export type LintSeverity = 'error' | 'warning' | 'info'

export interface ArchLintIssue {
  id: string
  severity: LintSeverity
  rule: string
  title: string
  detail: string
  assetId?: string
  relationId?: string
  canvasId?: string
}

function findFirstCanvasForAsset(project: ArchProjectFile, assetId: string): string | undefined {
  for (const canvas of Object.values(project.canvases)) {
    if (canvas.nodes.some((n) => n.assetId === assetId)) {
      return canvas.id
    }
  }
  return project.rootCanvasId
}

function extractIps(asset: AssetEntity): string[] {
  const ips: string[] = []
  for (const prop of asset.properties) {
    if (!/ip|地址|vip|host/i.test(prop.key)) continue
    const matches = prop.value.match(
      /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g
    )
    if (matches) ips.push(...matches)
  }
  return ips
}

export function lintArchitecture(project: ArchProjectFile): ArchLintIssue[] {
  const issues: ArchLintIssue[] = []
  const assets = Object.values(project.assets)
  const relations = Object.values(project.relations)

  // 1. 重复 IP 冲突扫描
  const ipOwners = new Map<string, AssetEntity[]>()
  for (const asset of assets) {
    for (const ip of extractIps(asset)) {
      const list = ipOwners.get(ip) ?? []
      list.push(asset)
      ipOwners.set(ip, list)
    }
  }
  for (const [ip, owners] of ipOwners.entries()) {
    if (owners.length > 1) {
      issues.push({
        id: `dup-ip-${ip}`,
        severity: 'error',
        rule: 'duplicate-ip',
        title: `重复 IP 地址冲突 (${ip})`,
        detail: `${owners.map((a) => a.name).join('、')} 使用了相同的 IP 地址 ${ip}，请核对是否误填。`,
        assetId: owners[0].id,
        canvasId: findFirstCanvasForAsset(project, owners[0].id)
      })
    }
  }

  // 2. 孤立节点（无任何连线且无容器/宿主关系）
  const connectedAssets = new Set<string>()
  for (const rel of relations) {
    connectedAssets.add(rel.sourceAssetId)
    connectedAssets.add(rel.targetAssetId)
  }
  const hostChildren = new Set<string>()
  for (const asset of assets) {
    if (asset.deployedOnAssetId) {
      hostChildren.add(asset.deployedOnAssetId)
      hostChildren.add(asset.id)
    }
  }
  for (const canvas of Object.values(project.canvases)) {
    const nodeMap = new Map(canvas.nodes.map((n) => [n.id, n]))
    for (const node of canvas.nodes) {
      if (node.parentViewNodeId && nodeMap.has(node.parentViewNodeId)) {
        hostChildren.add(node.assetId)
        const parent = nodeMap.get(node.parentViewNodeId)
        if (parent) hostChildren.add(parent.assetId)
      }
    }
  }

  for (const asset of assets) {
    if (!connectedAssets.has(asset.id) && !hostChildren.has(asset.id)) {
      issues.push({
        id: `isolated-${asset.id}`,
        severity: 'warning',
        rule: 'isolated-node',
        title: `孤立资源节点「${asset.name}」`,
        detail: '该节点当前未连接任何通信链路，也未归属于任何宿主机容器。',
        assetId: asset.id,
        canvasId: findFirstCanvasForAsset(project, asset.id)
      })
    }
  }

  // 3. 疑似单点风险（关键中间件或网络网关未标注主从/集群/双活）
  const haPattern = /集群|cluster|主从|主备|双活|ha|哨兵|replica|多活|负载均衡|vip|2台|多节点/i
  for (const asset of assets) {
    if (asset.layer !== 'middleware' && asset.layer !== 'network') continue
    const blob = [
      asset.name,
      asset.summary,
      ...asset.properties.map((p) => `${p.key}:${p.value}`)
    ].join(' ')
    if (!haPattern.test(blob)) {
      issues.push({
        id: `spof-${asset.id}`,
        severity: 'warning',
        rule: 'single-point',
        title: `疑似单点故障隐患「${asset.name}」`,
        detail: '关键中间件或网络入口未见集群、主从或高可用标识，评审时建议补充冗余说明。',
        assetId: asset.id,
        canvasId: findFirstCanvasForAsset(project, asset.id)
      })
    }
  }

  // 4. 缺少端口/协议说明的空连线
  for (const rel of relations) {
    const labelEmpty = !rel.shortLabel.trim() || rel.shortLabel.trim() === '调用'
    if (labelEmpty && rel.properties.length === 0) {
      const src = project.assets[rel.sourceAssetId]?.name ?? rel.sourceAssetId
      const dst = project.assets[rel.targetAssetId]?.name ?? rel.targetAssetId
      issues.push({
        id: `empty-rel-${rel.id}`,
        severity: 'info',
        rule: 'empty-relation',
        title: `连线缺少协议或端口参数（${src} → ${dst}）`,
        detail: '建议补充短标签（如 HTTPS :443）或端口协议参数，方便导出端口矩阵。',
        relationId: rel.id,
        assetId: rel.sourceAssetId,
        canvasId: findFirstCanvasForAsset(project, rel.sourceAssetId)
      })
    }
  }

  // 5. 空壳子画布
  for (const canvas of Object.values(project.canvases)) {
    if (canvas.id !== project.rootCanvasId && canvas.nodes.length === 0) {
      issues.push({
        id: `empty-canvas-${canvas.id}`,
        severity: 'info',
        rule: 'empty-subcanvas',
        title: `空内部详情画布「${canvas.name}」`,
        detail: '已创建该子画布但尚未放入任何内部模块节点。',
        canvasId: canvas.id,
        assetId: canvas.parentAssetId
      })
    }
  }

  return issues
}
