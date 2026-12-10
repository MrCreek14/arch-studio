import { Boxes, Code2, Database, Network, Puzzle, Server, type LucideIcon } from 'lucide-react'
import type {
  ArchLayer,
  ArchProjectFile,
  Model3DPreset,
  RelationCategory,
  RelationEntity
} from '../../../shared/schema'

export const DND_TEMPLATE_ID = 'application/x-archstudio-template-id'
export const DND_ASSET_ID = 'application/x-archstudio-asset-id'

export interface ArchLayerMeta {
  layer: ArchLayer
  label: string
  shortLabel: string
  stripeClass: string
  dotClass: string
  badgeClass: string
  icon: LucideIcon
  defaultModel3d: Model3DPreset
}

export const ARCH_LAYER_META: Record<ArchLayer, ArchLayerMeta> = {
  physical: {
    layer: 'physical',
    label: '物理基础设施',
    shortLabel: '物理层',
    stripeClass: 'bg-slate-500',
    dotClass: 'bg-slate-500',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: Server,
    defaultModel3d: 'physical_server'
  },
  network: {
    layer: 'network',
    label: '网络与安全',
    shortLabel: '网络层',
    stripeClass: 'bg-sky-500',
    dotClass: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    icon: Network,
    defaultModel3d: 'switch_router'
  },
  middleware: {
    layer: 'middleware',
    label: '中间件与存储',
    shortLabel: '中间件',
    stripeClass: 'bg-amber-500',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    icon: Database,
    defaultModel3d: 'database'
  },
  application: {
    layer: 'application',
    label: '应用与服务',
    shortLabel: '应用层',
    stripeClass: 'bg-blue-600',
    dotClass: 'bg-blue-600',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: Boxes,
    defaultModel3d: 'service_box'
  },
  code: {
    layer: 'code',
    label: '代码与模块',
    shortLabel: '代码层',
    stripeClass: 'bg-emerald-600',
    dotClass: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: Code2,
    defaultModel3d: 'code_module'
  },
  custom: {
    layer: 'custom',
    label: '自定义分组',
    shortLabel: '自定义',
    stripeClass: 'bg-violet-500',
    dotClass: 'bg-violet-500',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    icon: Puzzle,
    defaultModel3d: 'service_box'
  }
}

export const ARCH_LAYERS: ArchLayerMeta[] = [
  ARCH_LAYER_META.physical,
  ARCH_LAYER_META.network,
  ARCH_LAYER_META.middleware,
  ARCH_LAYER_META.application,
  ARCH_LAYER_META.code,
  ARCH_LAYER_META.custom
]

export function guessExcelMapping(headers: string[]): {
  nameColumn: number
  layerColumn?: number
  summaryColumn?: number
} {
  const lowerHeaders = headers.map((item) => item.trim().toLowerCase())

  let nameColumn = lowerHeaders.findIndex((item) =>
    /^(资源名称|名称|资产名称|设备名称|服务名称|系统名称|模块名称|name|hostname)$/.test(item)
  )
  if (nameColumn < 0) {
    nameColumn = lowerHeaders.findIndex((item) => /名称|主机名|服务名|资源名|name/.test(item))
  }
  if (nameColumn < 0) nameColumn = 0

  const layerIndex = lowerHeaders.findIndex(
    (item, idx) =>
      idx !== nameColumn && /层级|所属层|架构层|分类|类型|layer|tier|category/.test(item)
  )
  const summaryIndex = lowerHeaders.findIndex(
    (item, idx) =>
      idx !== nameColumn &&
      idx !== layerIndex &&
      /简要作用|作用|职责|描述|说明|备注|summary|description|desc/.test(item)
  )

  return {
    nameColumn,
    layerColumn: layerIndex >= 0 ? layerIndex : undefined,
    summaryColumn: summaryIndex >= 0 ? summaryIndex : undefined
  }
}

export function countAssetUsage(project: ArchProjectFile, assetId: string): number {
  let count = 0
  for (const canvas of Object.values(project.canvases)) {
    for (const node of canvas.nodes) {
      if (node.assetId === assetId) count += 1
    }
  }
  return count
}

export function getAssetUsageMap(project: ArchProjectFile): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const canvas of Object.values(project.canvases)) {
    for (const node of canvas.nodes) {
      counts[node.assetId] = (counts[node.assetId] ?? 0) + 1
    }
  }
  return counts
}

export interface RelationCategoryMeta {
  category: RelationCategory
  label: string
  defaultColor: string
  defaultLineStyle: RelationEntity['lineStyle']
}

export const RELATION_CATEGORY_META: Record<RelationCategory, RelationCategoryMeta> = {
  network: {
    category: 'network',
    label: '网络通信 / 防火墙',
    defaultColor: '#0284c7',
    defaultLineStyle: 'solid'
  },
  rpc_api: {
    category: 'rpc_api',
    label: '服务接口调用',
    defaultColor: '#2563eb',
    defaultLineStyle: 'solid'
  },
  data_flow: {
    category: 'data_flow',
    label: '数据流转 / 同步',
    defaultColor: '#d97706',
    defaultLineStyle: 'dashed'
  },
  deployment: {
    category: 'deployment',
    label: '部署承载关系',
    defaultColor: '#64748b',
    defaultLineStyle: 'dotted'
  },
  dependency: {
    category: 'dependency',
    label: '代码或组件依赖',
    defaultColor: '#059669',
    defaultLineStyle: 'dashed'
  }
}

export const RELATION_CATEGORIES: RelationCategoryMeta[] = [
  RELATION_CATEGORY_META.network,
  RELATION_CATEGORY_META.rpc_api,
  RELATION_CATEGORY_META.data_flow,
  RELATION_CATEGORY_META.deployment,
  RELATION_CATEGORY_META.dependency
]

export const EDGE_COLOR_PRESETS = [
  { label: '科技蓝', value: '#2563eb' },
  { label: '网络青', value: '#0284c7' },
  { label: '数据琥珀', value: '#d97706' },
  { label: '模块翠绿', value: '#059669' },
  { label: '告警玫红', value: '#e11d48' },
  { label: '沉稳灰', value: '#64748b' }
]

export const MODEL_3D_PRESET_OPTIONS: Array<{ value: Model3DPreset; label: string }> = [
  { value: 'physical_server', label: '物理服务器' },
  { value: 'server_rack', label: '机柜 / 机架' },
  { value: 'firewall', label: '防火墙网关' },
  { value: 'load_balancer', label: '负载均衡器' },
  { value: 'switch_router', label: '交换机 / 路由器' },
  { value: 'database', label: '数据库实例' },
  { value: 'cache_node', label: '内存缓存节点' },
  { value: 'message_queue', label: '消息队列集群' },
  { value: 'service_box', label: '应用服务节点' },
  { value: 'code_module', label: '代码 / 算法模块' },
  { value: 'container_zone', label: '容器承载宿主机' }
]

export const ASSET_TAG_COLOR_PRESETS = [
  { label: '生产蓝', value: '#2563eb' },
  { label: '灾备青', value: '#0d9488' },
  { label: '测试琥珀', value: '#d97706' },
  { label: '核心玫红', value: '#e11d48' },
  { label: '扩展紫', value: '#7c3aed' },
  { label: '基础灰', value: '#475569' }
]

export const ASSET_TAG_LABEL_PRESETS = ['生产', '灾备', '测试', '核心', 'DMZ']

export const ANNOTATION_COLOR_PRESETS = [
  { label: '科技蓝', value: '#2563eb' },
  { label: '安全青', value: '#0d9488' },
  { label: '隔离琥珀', value: '#d97706' },
  { label: '告警玫红', value: '#e11d48' },
  { label: '中性灰', value: '#64748b' }
]
