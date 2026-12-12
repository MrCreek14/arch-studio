/**
 * ArchStudio 核心数据契约 (Single Source of Truth)
 * 严禁将动态属性(properties)冗余存入 React Flow 的 node.data 中。
 * 2D 画布与 3D 场景均只保存对 AssetEntity / RelationEntity 的 ID 引用。
 */

export const CURRENT_SCHEMA_VERSION = '1.0.0';

/** 全栈架构层级（支持 3D 悬浮分层玻璃板自动分层） */
export type ArchLayer =
  | 'physical'     // 物理层（机房、机柜、物理机、存储阵列）
  | 'network'      // 网络层（交换机、防火墙、负载均衡、网关）
  | 'middleware'   // 中间件层（数据库、缓存、消息队列、注册中心）
  | 'application'  // 应用服务层（微服务、容器、后端服务、前端应用）
  | 'code'         // 代码模块层（核心模块、SDK、任务调度、算法组件）
  | 'custom';      // 自定义扩展层

/** 内置 3D 模型预设标识（M3 先用基础几何体映射，后期可无缝替换 .glb） */
export type Model3DPreset =
  | 'server_rack'
  | 'physical_server'
  | 'firewall'
  | 'load_balancer'
  | 'switch_router'
  | 'database'
  | 'cache_node'
  | 'message_queue'
  | 'service_box'
  | 'code_module'
  | 'container_zone';

/** 有序动态属性项（100% 保留不同团队 Excel 的原始列名与列顺序） */
export interface DynamicProperty {
  key: string;             // 原始 Excel 列名，如 "内网IP"、"CPU规格"、"代码仓库"
  value: string;           // 属性值（统一转字符串存储，便于展示与搜索）
  sensitive?: boolean;     // 为 true 时，发往 AI 规划接口前自动脱敏替换
}

// ============================================================================
// 第一层：全局模板库（持久化在本地 SQLite，独立于单个方案文件）
// ============================================================================

export interface TemplateGroup {
  id: string;
  name: string;            // 默认取自 "Excel文件名 - Sheet名"，允许重命名
  sourceFileName?: string;
  sheetName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResourceTemplate {
  id: string;
  groupId: string;
  name: string;            // 固定内核 1：资源名称
  layer: ArchLayer;        // 固定内核 2：所属层级
  summary: string;         // 固定内核 3：简要作用
  defaultProperties: DynamicProperty[]; // 其余 Excel 列原样保留
  defaultVisibleKeys: string[];         // 卡片默认外显字段（最多 3 个 key）
  iconKey?: string;
  model3dPreset: Model3DPreset;
  isContainerByDefault?: boolean;       // 如机房、宿主机默认作为容器框
  createdAt: string;
  updatedAt: string;
}

/** 预设富属性连线模板 */
export interface EdgeTemplate {
  id: string;
  name: string;            // 如 "内网 RPC 调用"、"跨网段防火墙策略"、"主从数据同步"
  category: RelationCategory;
  shortLabelPattern: string; // 如 "HTTPS :443"
  defaultProperties: DynamicProperty[];
  lineStyle: 'solid' | 'dashed' | 'dotted';
  color?: string;
}

// ============================================================================
// 第二层：方案资产池与关系池（当前方案的唯一真源，导出清单绝不重复统计）
// ============================================================================

export interface TemplateProvenance {
  templateId: string;
  templateName: string;
  linkedAt: string;
}

export type ArchitectureTier = 'core' | 'ha_addon';
export type ArchitectureVariant = 'ha' | 'basic';
export type FlowKind = 'read' | 'write' | 'async' | 'replication' | 'failover' | 'security';

/** 方案内的独立资产实体（松耦合快照，全局唯一 ID） */
export interface AssetEntity {
  id: string;
  name: string;
  layer: ArchLayer;
  summary: string;
  properties: DynamicProperty[];
  visibleKeys: string[];                // 当前节点卡片外显字段（最多 3 个）
  iconKey?: string;
  model3dPreset: Model3DPreset;
  isContainer?: boolean;                // 是否支持拖入子模块（如物理服务器）
  /** 松耦合模板来源追溯（改全局模板不影响此快照） */
  provenance?: TemplateProvenance;
  /** 部署归属：若该模块部署在某台物理机/容器内，记录宿主 AssetEntity.id */
  deployedOnAssetId?: string;
  /** 下钻子画布 ID：双击该节点可进入其内部详细架构画布 */
  childCanvasId?: string;
  /** 自定义本地 .glb 3D 模型 DataURL（离线随工程保存） */
  customGlbBase64?: string;
  customGlbName?: string;
  /** 环境或自定义标签着色（如生产/灾备/核心） */
  tagLabel?: string;
  tagColor?: string;
  businessRole?: string;
  resiliencePromise?: string;
  tier?: ArchitectureTier;
  /** 通俗的业务价值说明 */
  businessSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export type RelationCategory =
  | 'network'      // 网络通信 / 防火墙策略
  | 'rpc_api'      // 服务接口调用
  | 'data_flow'    // 数据流转 / 同步
  | 'deployment'   // 部署承载关系
  | 'dependency';  // 代码或组件依赖

/** 一等公民：富属性连线关系实体（绑定在两个真实资产之间） */
export interface RelationEntity {
  id: string;
  sourceAssetId: string;
  targetAssetId: string;
  category: RelationCategory;
  direction: 'unidirectional' | 'bidirectional';
  shortLabel: string;                   // 画布连线上的极简摘要，如 "TCP:3306"
  properties: DynamicProperty[];        // 协议、源/目的端口、QPS、带宽、鉴权、备注等
  lineStyle: 'solid' | 'dashed' | 'dotted';
  color?: string;
  provenanceTemplateId?: string;
  /** 2D 连线路由模式与拐点微调偏移 */
  routeType?: 'smoothstep' | 'orthogonal' | 'straight' | 'bezier-curve' | 'bezier';
  controlOffset?: { x: number; y: number };
  flowKind?: FlowKind;
  tier?: ArchitectureTier;
  /** 业务说明 */
  businessSummary?: string;
}

// ============================================================================
// 第三层：画布视图投影（支持主画布 + 任意多级下钻子画布 + 跨图复用同一资产）
// ============================================================================

export interface ViewNode {
  id: string;                           // 视图节点 ID（仅在当前画布内唯一）
  assetId: string;                      // 指向 AssetEntity.id（同一资产可在多图出现）
  position: { x: number; y: number };
  size?: { width: number; height: number };
  /** 同画布内空间嵌套（如模块框拖入服务器容器内，指向同画布容器 ViewNode.id） */
  parentViewNodeId?: string;
  /** 当前画布中负责一起移动的分区框。 */
  zoneAnnotationId?: string;
  zIndex?: number;
}

export interface ViewEdge {
  id: string;                           // 视图连线 ID
  relationId: string;                   // 指向 RelationEntity.id
  sourceViewNodeId: string;
  targetViewNodeId: string;
  sourceHandle?: string;
  targetHandle?: string;
}

/** 画布标注（逻辑分区框 VPC/DMZ 或画布便签），不计入资产台账。 */
export interface CanvasAnnotation {
  id: string;
  kind: 'zone' | 'note';
  title: string;
  content?: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  color?: string;
  /** 手动新建的分区框可组合节点。旧分区框不含此字段。 */
  groupsNodes?: true;
}

export interface CanvasView {
  id: string;
  name: string;                         // 如 "全栈总架构" 或 "订单服务内部代码结构"
  parentAssetId?: string;               // 顶层主画布为 undefined；子画布指向宿主资产 ID
  nodes: ViewNode[];
  edges: ViewEdge[];
  annotations?: CanvasAnnotation[];
  viewport?: { x: number; y: number; zoom: number };
}

// ============================================================================
// 演示层：视角书签 + 3D 双模式 + AI 导演剧本
// ============================================================================

export type PresentationRenderMode = '2d' | '3d-layered' | '3d-sandbox';

export interface Camera3DState {
  position: [number, number, number];
  target: [number, number, number];
}

/** 视角书签（M3 基础演示能力） */
export interface CameraBookmark {
  id: string;
  title: string;                        // 如 "1. 物理机房总览"
  canvasId: string;
  renderMode: PresentationRenderMode;
  viewport2d?: { x: number; y: number; zoom: number };
  camera3d?: Camera3DState;
  focusedAssetId?: string;              // 切到此书签时自动展开其右侧属性卡
  traceHighlightAssetId?: string;       // 切到此书签时自动点亮该资源的关联全链路
}

/** AI 规划生成的演示步骤（M4 导演剧本，用户可手动增删改顺序） */
export interface DirectorStep {
  id: string;
  order: number;
  title: string;
  canvasId: string;
  renderMode: PresentationRenderMode;
  /** 放映此 3D 架构镜头时自动环绕。 */
  autoRotate?: boolean;
  durationSec: number;                  // 自动演播/录屏停留时长（秒）
  camera3d?: Camera3DState;
  focusedAssetId?: string;
  focusedRelationId?: string;
  traceHighlightAssetId?: string;
  highlightPropertyKeys?: string[];     // 右侧属性卡重点高亮的字段名
  narration: string;                    // 演讲提词 / 底部字幕
  slideKind?: 'scene' | 'cover' | 'section';
  slideSubtitle?: string;
  drillId?: string;
  architectureVariant?: ArchitectureVariant;
  autoCompareResult?: boolean;
  viewport2d?: { x: number; y: number; zoom: number };
}

/** 命名视角过滤配置（多视角图层过滤） */
export interface ArchPerspective {
  id: string;
  name: string;
  visibleLayers: ArchLayer[];
  visibleRelationCategories: RelationCategory[];
  createdAt: string;
}

export interface PresentationScript {
  id: string;
  name: string;
  promptSummary?: string;
  steps: DirectorStep[];
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 自包含工程包 (.archx 内 project.json 顶层结构)
// ============================================================================

export interface ExecutiveOverview {
  headline?: string;
  slaMetrics: Array<{ id: string; label: string; value: string; linkedAssetIds?: string[] }>;
}

export interface DrillOutcome {
  rtoLabel: string;
  businessImpact: string;
  dataLoss: string;
  summary: string;
}

export interface ResilienceDrill {
  id: string;
  name: string;
  kind: 'node_outage' | 'traffic_spike' | 'attack_mitigation';
  targetAssetIds: string[];
  failoverAssetIds?: string[];
  brokenRelationIds?: string[];
  rerouteRelationIds?: string[];
  haOutcome: DrillOutcome;
  basicOutcome: DrillOutcome;
}

export interface ArchProjectFile {
  executiveOverview?: ExecutiveOverview;
  drills?: ResilienceDrill[];
  schemaVersion: string;
  projectId: string;
  name: string;
  description?: string;
  rootCanvasId: string;
  /** 资产池（Record 查找为 O(1)） */
  assets: Record<string, AssetEntity>;
  /** 关系池 */
  relations: Record<string, RelationEntity>;
  /** 所有画布（主画布 + 全部下钻子画布） */
  canvases: Record<string, CanvasView>;
  bookmarks: CameraBookmark[];
  scripts: PresentationScript[];
  perspectives?: ArchPerspective[];
  glossary?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// AI 配置（纯本地加密/本地文件保存，仅在用户触发 AI 规划时发起请求）
// ============================================================================

export interface AIProviderConfig {
  enabled: boolean;
  baseUrl: string;                      // 兼容公网 OpenAI / DeepSeek 或内网 Ollama/vLLM
  apiKey: string;
  model: string;
  enableAutoRedaction: boolean;         // 默认 true：自动脱敏 IP、内网域名、凭据字段
  customRedactionKeywords: string[];    // 用户追加的敏感列名关键词，如 "密码","密钥","内网IP"
}

// ============================================================================
// M5 新增：内置方案库与扁平一级分类（持久化在本地 SQLite）
// ============================================================================

export type AppViewMode = 'gallery' | 'editor';

/** 扁平一级分类 */
export interface ProjectCategory {
  id: string;
  name: string;
  color: string;          // 克制色点，如 '#2563EB' | '#0D9488' | '#D97706' | '#475569'
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** 首页画廊列表轻量化元数据（不一次性拉取庞大的 project_json，保证百个方案秒开） */
export interface ProjectSummaryMeta {
  id: string;
  categoryId: string | null;   // null 代表未分类
  name: string;
  description: string;
  isStarred: boolean;
  thumbnailDataUrl: string | null; // 压缩后的 640×400 JPEG DataURL
  assetCount: number;
  canvasCount: number;
  createdAt: string;
  updatedAt: string;
}


