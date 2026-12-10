import { nanoid } from 'nanoid'
import {
  CURRENT_SCHEMA_VERSION,
  type ArchLayer,
  type ArchProjectFile,
  type AssetEntity,
  type CanvasAnnotation,
  type Model3DPreset,
  type RelationCategory,
  type RelationEntity,
  type ViewEdge,
  type ViewNode
} from '../../../shared/schema'

export interface StarterBlueprintMeta {
  id: string
  name: string
  categoryTag: string
  summary: string
  assetCount: number
  relationCount: number
  buildProject: () => ArchProjectFile
}

interface BlueprintAssetDef {
  key: string
  name: string
  layer: ArchLayer
  model3dPreset: Model3DPreset
  summary: string
  businessSummary: string
  x: number
  y: number
  properties: Array<{ key: string; value: string; sensitive?: boolean }>
  visibleKeys: string[]
  tagLabel?: string
  tagColor?: string
}

interface BlueprintRelDef {
  from: string
  to: string
  category: RelationCategory
  shortLabel: string
  direction?: 'unidirectional' | 'bidirectional'
  businessSummary?: string
}

function assembleBlueprint(params: {
  name: string
  description: string
  assets: BlueprintAssetDef[]
  relations: BlueprintRelDef[]
  annotations?: Array<Omit<CanvasAnnotation, 'id'>>
  scriptTitle: string
}): ArchProjectFile {
  const now = new Date().toISOString()
  const rootCanvasId = nanoid()
  const keyToAssetId = new Map<string, string>()
  const keyToViewNodeId = new Map<string, string>()
  const assets: Record<string, AssetEntity> = {}
  const nodes: ViewNode[] = []

  for (const def of params.assets) {
    const assetId = nanoid()
    const viewNodeId = nanoid()
    keyToAssetId.set(def.key, assetId)
    keyToViewNodeId.set(def.key, viewNodeId)
    assets[assetId] = {
      id: assetId,
      name: def.name,
      layer: def.layer,
      summary: def.summary,
      businessSummary: def.businessSummary,
      properties: def.properties,
      visibleKeys: def.visibleKeys,
      model3dPreset: def.model3dPreset,
      tagLabel: def.tagLabel,
      tagColor: def.tagColor,
      createdAt: now,
      updatedAt: now
    }
    nodes.push({
      id: viewNodeId,
      assetId,
      position: { x: def.x, y: def.y }
    })
  }

  const relations: Record<string, RelationEntity> = {}
  const edges: ViewEdge[] = []
  for (const relDef of params.relations) {
    const srcAssetId = keyToAssetId.get(relDef.from)
    const dstAssetId = keyToAssetId.get(relDef.to)
    const srcViewId = keyToViewNodeId.get(relDef.from)
    const dstViewId = keyToViewNodeId.get(relDef.to)
    if (!srcAssetId || !dstAssetId || !srcViewId || !dstViewId) continue
    const relId = nanoid()
    relations[relId] = {
      id: relId,
      sourceAssetId: srcAssetId,
      targetAssetId: dstAssetId,
      category: relDef.category,
      direction: relDef.direction ?? 'unidirectional',
      shortLabel: relDef.shortLabel,
      businessSummary: relDef.businessSummary,
      properties: [],
      lineStyle: relDef.category === 'data_flow' ? 'dashed' : 'solid'
    }
    edges.push({
      id: nanoid(),
      relationId: relId,
      sourceViewNodeId: srcViewId,
      targetViewNodeId: dstViewId
    })
  }

  const annotations: CanvasAnnotation[] = (params.annotations ?? []).map((a) => ({
    ...a,
    id: nanoid()
  }))

  const firstId = keyToAssetId.get(params.assets[0]?.key ?? '')
  const midId = keyToAssetId.get(params.assets[Math.floor(params.assets.length / 2)]?.key ?? '')

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    projectId: nanoid(),
    name: params.name,
    description: params.description,
    rootCanvasId,
    assets,
    relations,
    canvases: {
      [rootCanvasId]: {
        id: rootCanvasId,
        name: '全栈总架构',
        nodes,
        edges,
        annotations
      }
    },
    bookmarks: [],
    scripts: [
      {
        id: nanoid(),
        name: params.scriptTitle,
        steps: [
          {
            id: nanoid(),
            order: 1,
            title: params.name,
            slideKind: 'cover',
            slideSubtitle: params.description,
            canvasId: rootCanvasId,
            renderMode: '3d-layered',
            durationSec: 4,
            narration: `${params.name}：${params.description}`
          },
          {
            id: nanoid(),
            order: 2,
            title: '分层总览',
            canvasId: rootCanvasId,
            renderMode: '3d-layered',
            durationSec: 6,
            focusedAssetId: firstId,
            narration:
              '首先从 3D 分层视角俯瞰整体架构，清晰呈现网络入口、应用集群与数据存储的纵深隔离。'
          },
          {
            id: nanoid(),
            order: 3,
            title: '核心链路穿透',
            canvasId: rootCanvasId,
            renderMode: '3d-sandbox',
            durationSec: 7,
            focusedAssetId: midId,
            traceHighlightAssetId: midId,
            narration: '切换至沙盘视角并点亮核心业务节点全链路，直观看清上下游调用与容灾保障。'
          }
        ],
        createdAt: now,
        updatedAt: now
      }
    ],
    createdAt: now,
    updatedAt: now
  }
}

export const STARTER_BLUEPRINTS: StarterBlueprintMeta[] = [
  {
    id: 'bp-microservice-ha',
    name: '高可用微服务电商架构',
    categoryTag: '互联网 / 云原生',
    summary:
      '涵盖 WAF 安全边界、Nginx 双活网关、订单/支付微服务、Redis 哨兵与 MySQL 主从读写分离。',
    assetCount: 8,
    relationCount: 7,
    buildProject: () =>
      assembleBlueprint({
        name: '高可用微服务电商架构',
        description: '面向高并发交易场景的多层解耦与高可用参考架构',
        scriptTitle: '高可用交易架构 3 幕演播',
        annotations: [
          {
            kind: 'zone',
            title: 'DMZ 公网接入区',
            position: { x: 40, y: 40 },
            size: { width: 580, height: 185 },
            color: '#0d9488'
          },
          {
            kind: 'zone',
            title: '生产核心业务区 VPC',
            position: { x: 40, y: 245 },
            size: { width: 880, height: 390 },
            color: '#2563eb'
          }
        ],
        assets: [
          {
            key: 'waf',
            name: '云安全 WAF 防火墙',
            layer: 'network',
            model3dPreset: 'firewall',
            summary: '边界流量清洗与 CC/SQL 注入防护',
            businessSummary: '抵御外部恶意攻击，保障商城入口安全稳定',
            x: 80,
            y: 90,
            properties: [
              { key: '防护带宽', value: '20 Gbps' },
              { key: '部署模式', value: '双活集群' }
            ],
            visibleKeys: ['防护带宽', '部署模式'],
            tagLabel: 'DMZ',
            tagColor: '#0d9488'
          },
          {
            key: 'gw',
            name: 'Nginx 负载均衡网关',
            layer: 'network',
            model3dPreset: 'load_balancer',
            summary: 'HTTPS 卸载、灰度路由与限流',
            businessSummary: '统一流量调度，支持活动峰值平滑扩容',
            x: 360,
            y: 90,
            properties: [
              { key: 'VIP', value: '10.10.0.10', sensitive: true },
              { key: '高可用', value: 'Keepalived 主备' }
            ],
            visibleKeys: ['VIP', '高可用'],
            tagLabel: '核心',
            tagColor: '#2563eb'
          },
          {
            key: 'order',
            name: '订单中心微服务',
            layer: 'application',
            model3dPreset: 'service_box',
            summary: '下单、库存预占与状态机流转',
            businessSummary: '承载核心交易下单流程，支持横向多副本扩展',
            x: 120,
            y: 300,
            properties: [
              { key: '实例规格', value: '8C16G × 4副本' },
              { key: '端口', value: '8080' }
            ],
            visibleKeys: ['实例规格', '端口'],
            tagLabel: '生产',
            tagColor: '#2563eb'
          },
          {
            key: 'pay',
            name: '支付结算微服务',
            layer: 'application',
            model3dPreset: 'service_box',
            summary: '多渠道支付聚合与对账回调',
            businessSummary: '保障资金交易幂等可靠与实时对账',
            x: 420,
            y: 300,
            properties: [
              { key: '实例规格', value: '8C16G × 3副本' },
              { key: '端口', value: '8081' }
            ],
            visibleKeys: ['实例规格', '端口'],
            tagLabel: '核心',
            tagColor: '#e11d48'
          },
          {
            key: 'redis',
            name: 'Redis 哨兵缓存集群',
            layer: 'middleware',
            model3dPreset: 'cache_node',
            summary: '热点商品缓存与分布式锁',
            businessSummary: '将高频查询响应压缩至毫秒级，保护底层数据库',
            x: 80,
            y: 480,
            properties: [
              { key: '内网IP', value: '10.10.20.11', sensitive: true },
              { key: '架构', value: '一主二从三哨兵' }
            ],
            visibleKeys: ['架构'],
            tagLabel: '生产',
            tagColor: '#d97706'
          },
          {
            key: 'mq',
            name: 'Kafka 消息队列集群',
            layer: 'middleware',
            model3dPreset: 'message_queue',
            summary: '订单异步削峰与事件广播',
            businessSummary: '大促秒杀场景削峰填谷，防止系统雪崩',
            x: 360,
            y: 480,
            properties: [{ key: '集群规模', value: '3 Broker 集群' }],
            visibleKeys: ['集群规模']
          },
          {
            key: 'mysql',
            name: 'MySQL 主从数据库集群',
            layer: 'middleware',
            model3dPreset: 'database',
            summary: '交易订单持久化与读写分离',
            businessSummary: '核心账务与订单数据强一致落盘存储',
            x: 640,
            y: 480,
            properties: [
              { key: '内网IP', value: '10.10.30.20', sensitive: true },
              { key: '高可用', value: 'MGR 主从集群' }
            ],
            visibleKeys: ['高可用'],
            tagLabel: '核心',
            tagColor: '#e11d48'
          },
          {
            key: 'host',
            name: '核心计算物理集群',
            layer: 'physical',
            model3dPreset: 'server_rack',
            summary: '承载 K8s 容器节点的物理刀片机柜',
            businessSummary: '提供跨机架电源与网络冗余基础设施底座',
            x: 660,
            y: 280,
            properties: [{ key: '物理规格', value: '64C 256G × 6台' }],
            visibleKeys: ['物理规格']
          }
        ],
        relations: [
          { from: 'waf', to: 'gw', category: 'network', shortLabel: 'HTTPS :443' },
          { from: 'gw', to: 'order', category: 'rpc_api', shortLabel: 'HTTP :8080' },
          { from: 'gw', to: 'pay', category: 'rpc_api', shortLabel: 'HTTP :8081' },
          { from: 'order', to: 'redis', category: 'data_flow', shortLabel: 'TCP :6379' },
          { from: 'order', to: 'mq', category: 'data_flow', shortLabel: '异步下单事件' },
          { from: 'order', to: 'mysql', category: 'data_flow', shortLabel: 'JDBC :3306' },
          { from: 'pay', to: 'mysql', category: 'data_flow', shortLabel: '账务事务写' }
        ]
      })
  },
  {
    id: 'bp-finance-dr',
    name: '金融两地三中心双活灾备架构',
    categoryTag: '金融 / 政企合规',
    summary: 'GSLB 全局流量调度、同城双活核心集群与异地灾备同步链路，满足 RPO≈0 / RTO<30s。',
    assetCount: 6,
    relationCount: 5,
    buildProject: () =>
      assembleBlueprint({
        name: '金融两地三中心双活灾备架构',
        description: '同城双活 + 异地灾备的高等级金融连续性架构',
        scriptTitle: '金融容灾双活汇报剧本',
        annotations: [
          {
            kind: 'zone',
            title: '同城生产中心 A（主活）',
            position: { x: 40, y: 210 },
            size: { width: 320, height: 340 },
            color: '#2563eb'
          },
          {
            kind: 'zone',
            title: '同城双活中心 B',
            position: { x: 390, y: 210 },
            size: { width: 320, height: 340 },
            color: '#0d9488'
          },
          {
            kind: 'zone',
            title: '异地灾备中心 C',
            position: { x: 740, y: 210 },
            size: { width: 290, height: 340 },
            color: '#d97706'
          }
        ],
        assets: [
          {
            key: 'gslb',
            name: 'GSLB 全局流量调度',
            layer: 'network',
            model3dPreset: 'load_balancer',
            summary: '基于健康探针自动切换同城流量权重',
            businessSummary: '任一机房故障时 30 秒内自动完成流量无感切走',
            x: 280,
            y: 60,
            properties: [{ key: '切换RTO', value: '< 30秒' }],
            visibleKeys: ['切换RTO']
          },
          {
            key: 'appA',
            name: '中心A 交易应用集群',
            layer: 'application',
            model3dPreset: 'service_box',
            summary: '同城主活业务处理集群',
            businessSummary: '承担 50% 日常交易请求',
            x: 80,
            y: 260,
            properties: [{ key: '状态', value: '双活运行' }],
            visibleKeys: ['状态'],
            tagLabel: '生产',
            tagColor: '#2563eb'
          },
          {
            key: 'dbA',
            name: '中心A 分布式账务库',
            layer: 'middleware',
            model3dPreset: 'database',
            summary: '强同步主库集群',
            businessSummary: '保证同城数据零丢失',
            x: 80,
            y: 410,
            properties: [{ key: '同步RPO', value: '0' }],
            visibleKeys: ['同步RPO']
          },
          {
            key: 'appB',
            name: '中心B 交易应用集群',
            layer: 'application',
            model3dPreset: 'service_box',
            summary: '同城对等双活应用集群',
            businessSummary: '与中心A互为冗余备份',
            x: 430,
            y: 260,
            properties: [{ key: '状态', value: '双活运行' }],
            visibleKeys: ['状态'],
            tagLabel: '双活',
            tagColor: '#0d9488'
          },
          {
            key: 'dbB',
            name: '中心B 同步镜像库集群',
            layer: 'middleware',
            model3dPreset: 'database',
            summary: '同城光纤低延迟同步集群',
            businessSummary: '支持秒级接管读写',
            x: 430,
            y: 410,
            properties: [{ key: '光纤延迟', value: '< 2ms' }],
            visibleKeys: ['光纤延迟']
          },
          {
            key: 'drC',
            name: '异地灾备存储中心',
            layer: 'physical',
            model3dPreset: 'server_rack',
            summary: '千里之外的冷备与异步日志归档中心',
            businessSummary: '应对极端区域级灾难，守住数据底线',
            x: 770,
            y: 340,
            properties: [{ key: '同步方式', value: '异步专线复制' }],
            visibleKeys: ['同步方式'],
            tagLabel: '灾备',
            tagColor: '#d97706'
          }
        ],
        relations: [
          { from: 'gslb', to: 'appA', category: 'network', shortLabel: '50% 流量' },
          { from: 'gslb', to: 'appB', category: 'network', shortLabel: '50% 流量' },
          { from: 'appA', to: 'dbA', category: 'data_flow', shortLabel: '本地读写' },
          {
            from: 'dbA',
            to: 'dbB',
            category: 'data_flow',
            shortLabel: '同城强同步',
            direction: 'bidirectional'
          },
          { from: 'dbB', to: 'drC', category: 'data_flow', shortLabel: '异地异步灾备' }
        ]
      })
  },
  {
    id: 'bp-ai-inference',
    name: '企业级 AI 大模型推理平台',
    categoryTag: 'AI / 智算中心',
    summary: 'AI Gateway 鉴权限流、RAG 知识检索、向量数据库、vLLM GPU 推理集群与算力节点。',
    assetCount: 6,
    relationCount: 5,
    buildProject: () =>
      assembleBlueprint({
        name: '企业级 AI 大模型推理平台',
        description: '私有化大模型推理、RAG 检索增强与 GPU 算力调度架构',
        scriptTitle: 'AI 推理平台架构讲解',
        assets: [
          {
            key: 'ai-gw',
            name: 'AI API 网关',
            layer: 'network',
            model3dPreset: 'load_balancer',
            summary: 'Token 计费、敏感词过滤与模型路由',
            businessSummary: '统一管控企业内部门 AI 调用额度与合规审计',
            x: 80,
            y: 100,
            properties: [{ key: '协议', value: 'SSE / OpenAI API' }],
            visibleKeys: ['协议']
          },
          {
            key: 'rag',
            name: 'RAG 编排服务',
            layer: 'application',
            model3dPreset: 'service_box',
            summary: '企业文档切片、召回重排与提示词组装',
            businessSummary: '让大模型基于企业私有知识库精准作答，减少幻觉',
            x: 360,
            y: 100,
            properties: [{ key: '实例数', value: '4 节点集群' }],
            visibleKeys: ['实例数']
          },
          {
            key: 'vec',
            name: 'Milvus 向量数据库',
            layer: 'middleware',
            model3dPreset: 'database',
            summary: '亿级向量高维检索与持久化',
            businessSummary: '毫秒级匹配企业沉淀知识文档',
            x: 360,
            y: 280,
            properties: [{ key: '高可用', value: '分布式集群' }],
            visibleKeys: ['高可用']
          },
          {
            key: 'vllm',
            name: 'vLLM 推理引擎集群',
            layer: 'application',
            model3dPreset: 'code_module',
            summary: 'Continuous Batching 高吞吐模型推理',
            businessSummary: '最大化 GPU 显存利用率，降低单次问答算力成本',
            x: 660,
            y: 100,
            properties: [{ key: '吞吐', value: '1800 tok/s' }],
            visibleKeys: ['吞吐']
          },
          {
            key: 'gpu',
            name: '智算 GPU 服务器集群',
            layer: 'physical',
            model3dPreset: 'physical_server',
            summary: '8 卡高速互联算力节点',
            businessSummary: '为大模型推理提供充沛本地私有算力',
            x: 660,
            y: 280,
            properties: [{ key: '算力配置', value: '8×GPU 节点 × 4台' }],
            visibleKeys: ['算力配置']
          },
          {
            key: 'obs',
            name: '模型权重对象存储',
            layer: 'middleware',
            model3dPreset: 'cache_node',
            summary: '大模型权重与微调语料冷热存储',
            businessSummary: '统一托管各版本基础模型与行业微调权重',
            x: 80,
            y: 280,
            properties: [{ key: '容量', value: '200 TB 集群' }],
            visibleKeys: ['容量']
          }
        ],
        relations: [
          { from: 'ai-gw', to: 'rag', category: 'rpc_api', shortLabel: 'HTTPS SSE' },
          { from: 'rag', to: 'vec', category: 'data_flow', shortLabel: 'gRPC 向量检索' },
          { from: 'rag', to: 'vllm', category: 'rpc_api', shortLabel: '推理请求' },
          { from: 'vllm', to: 'gpu', category: 'deployment', shortLabel: 'NVLink 调度' },
          { from: 'vllm', to: 'obs', category: 'data_flow', shortLabel: '加载模型权重' }
        ]
      })
  },
  {
    id: 'bp-iiot-edge-cloud',
    name: '工业物联网边云协同架构',
    categoryTag: '工业制造 / IoT',
    summary: '车间 PLC 采集、工业边缘网关、MQTT 接入集群、时序数据库与生产数字孪生看板。',
    assetCount: 6,
    relationCount: 5,
    buildProject: () =>
      assembleBlueprint({
        name: '工业物联网边云协同架构',
        description: '从车间设备端到云端数据湖的边云协同工业互联网架构',
        scriptTitle: '工业边云协同架构演播',
        assets: [
          {
            key: 'plc',
            name: '产线 PLC 与传感器群',
            layer: 'physical',
            model3dPreset: 'physical_server',
            summary: '车间设备运行状态与温振高频采集',
            businessSummary: '实时感知产线运行健康状态',
            x: 80,
            y: 120,
            properties: [{ key: '协议', value: 'OPC-UA / Modbus' }],
            visibleKeys: ['协议']
          },
          {
            key: 'edge',
            name: '工业边缘计算网关',
            layer: 'network',
            model3dPreset: 'switch_router',
            summary: '断网续传、协议转换与边缘规则预警',
            businessSummary: '网络波动时产线不停摆，异常 10ms 级本地停机保护',
            x: 340,
            y: 120,
            properties: [{ key: '冗余', value: '双机热备' }],
            visibleKeys: ['冗余']
          },
          {
            key: 'mqtt',
            name: 'EMQX 物联网接入集群',
            layer: 'middleware',
            model3dPreset: 'message_queue',
            summary: '百万级长连接与设备指令下发',
            businessSummary: '稳定承载全厂万台设备毫秒级数据上报',
            x: 620,
            y: 120,
            properties: [{ key: '集群', value: '3 节点高可用' }],
            visibleKeys: ['集群']
          },
          {
            key: 'tsdb',
            name: '时序数据库集群',
            layer: 'middleware',
            model3dPreset: 'database',
            summary: '高频工业遥测指标高压缩存储',
            businessSummary: '支持数年历史工艺曲线秒级回溯分析',
            x: 620,
            y: 300,
            properties: [{ key: '高可用', value: '分布式副本集群' }],
            visibleKeys: ['高可用']
          },
          {
            key: 'twin',
            name: '数字孪生与预测性维护平台',
            layer: 'application',
            model3dPreset: 'service_box',
            summary: '设备故障预测、OEE 良率分析与看板',
            businessSummary: '提前预警关键设备磨损，降低非计划停机损失',
            x: 340,
            y: 300,
            properties: [{ key: '运行环境', value: '生产 K8s 集群' }],
            visibleKeys: ['运行环境']
          },
          {
            key: 'algo',
            name: '视觉质检与预警算法模块',
            layer: 'code',
            model3dPreset: 'code_module',
            summary: '产线缺陷识别与振动异常评分模型',
            businessSummary: '替代人工目检，提升质检一致性与效率',
            x: 80,
            y: 300,
            properties: [{ key: '模型引擎', value: 'ONNX Runtime' }],
            visibleKeys: ['模型引擎']
          }
        ],
        relations: [
          { from: 'plc', to: 'edge', category: 'network', shortLabel: 'OPC-UA' },
          { from: 'edge', to: 'mqtt', category: 'network', shortLabel: 'MQTTS :8883' },
          { from: 'mqtt', to: 'tsdb', category: 'data_flow', shortLabel: '高频时序入库' },
          { from: 'twin', to: 'tsdb', category: 'data_flow', shortLabel: 'SQL 查询指标' },
          { from: 'twin', to: 'algo', category: 'dependency', shortLabel: '调用算法预测' }
        ]
      })
  }
]
