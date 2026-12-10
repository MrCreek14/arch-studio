import { CURRENT_SCHEMA_VERSION, type ArchProjectFile } from '../shared/schema'

const now = '2026-12-08T00:00:00.000Z'

export const MOCK_STANDALONE_PROJECT: ArchProjectFile = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  projectId: 'demo-arch-01',
  name: '电商核心交易平台（示例）',
  description: '离线单文件交互演示样例工程',
  rootCanvasId: 'canvas-root',
  assets: {
    'asset-fw': {
      id: 'asset-fw',
      name: '边界防火墙 FW-01',
      layer: 'network',
      summary: 'DMZ 入口安全隔离与南北向策略管控',
      properties: [
        { key: '管理IP', value: '10.10.0.254' },
        { key: '吞吐', value: '40 Gbps' }
      ],
      visibleKeys: ['管理IP', '吞吐'],
      model3dPreset: 'firewall',
      createdAt: now,
      updatedAt: now
    },
    'asset-gw': {
      id: 'asset-gw',
      name: 'API 统一网关',
      layer: 'network',
      summary: 'HTTPS 终结、路由转发与限流鉴权',
      properties: [
        { key: 'VIP', value: '10.10.1.10' },
        { key: '端口', value: '443' }
      ],
      visibleKeys: ['VIP', '端口'],
      model3dPreset: 'load_balancer',
      createdAt: now,
      updatedAt: now
    },
    'asset-host': {
      id: 'asset-host',
      name: '物理宿主机 Node-01',
      layer: 'physical',
      summary: '核心业务计算节点（容器承载）',
      properties: [
        { key: '内网IP', value: '10.10.2.11' },
        { key: '规格', value: '64C / 256G' }
      ],
      visibleKeys: ['内网IP', '规格'],
      model3dPreset: 'container_zone',
      isContainer: true,
      createdAt: now,
      updatedAt: now
    },
    'asset-order': {
      id: 'asset-order',
      name: '订单中心服务',
      layer: 'application',
      summary: '下单编排、状态机与分布式事务协调',
      properties: [
        { key: '端口', value: '8080' },
        { key: '副本数', value: '4' }
      ],
      visibleKeys: ['端口', '副本数'],
      model3dPreset: 'service_box',
      deployedOnAssetId: 'asset-host',
      childCanvasId: 'canvas-order-inner',
      createdAt: now,
      updatedAt: now
    },
    'asset-pay': {
      id: 'asset-pay',
      name: '支付网关服务',
      layer: 'application',
      summary: '清结算通道对接与幂等校验',
      properties: [
        { key: '端口', value: '8090' },
        { key: 'SLA', value: '99.99%' }
      ],
      visibleKeys: ['端口', 'SLA'],
      model3dPreset: 'service_box',
      deployedOnAssetId: 'asset-host',
      createdAt: now,
      updatedAt: now
    },
    'asset-redis': {
      id: 'asset-redis',
      name: 'Redis 集群缓存',
      layer: 'middleware',
      summary: '分布式锁与热点库存缓存',
      properties: [
        { key: '内网IP', value: '10.10.3.20' },
        { key: '端口', value: '6379' }
      ],
      visibleKeys: ['内网IP', '端口'],
      model3dPreset: 'cache_node',
      createdAt: now,
      updatedAt: now
    },
    'asset-mysql': {
      id: 'asset-mysql',
      name: 'MySQL 主从库',
      layer: 'middleware',
      summary: '订单交易主数据持久化存储',
      properties: [
        { key: '内网IP', value: '10.10.3.30' },
        { key: '端口', value: '3306' }
      ],
      visibleKeys: ['内网IP', '端口'],
      model3dPreset: 'database',
      createdAt: now,
      updatedAt: now
    },
    'asset-mod-fsm': {
      id: 'asset-mod-fsm',
      name: '订单状态机引擎',
      layer: 'code',
      summary: '核心交易状态流转驱动模块',
      properties: [{ key: '包路径', value: 'com.mall.order.fsm' }],
      visibleKeys: ['包路径'],
      model3dPreset: 'code_module',
      createdAt: now,
      updatedAt: now
    },
    'asset-mod-lock': {
      id: 'asset-mod-lock',
      name: '库存预占锁组件',
      layer: 'code',
      summary: '基于 Lua 脚本的原子扣减封装',
      properties: [{ key: '包路径', value: 'com.mall.order.lock' }],
      visibleKeys: ['包路径'],
      model3dPreset: 'code_module',
      createdAt: now,
      updatedAt: now
    }
  },
  relations: {
    'rel-1': {
      id: 'rel-1',
      sourceAssetId: 'asset-fw',
      targetAssetId: 'asset-gw',
      category: 'network',
      direction: 'unidirectional',
      shortLabel: 'HTTPS :443',
      properties: [
        { key: '协议', value: 'HTTPS' },
        { key: '目标端口', value: '443' }
      ],
      lineStyle: 'solid'
    },
    'rel-2': {
      id: 'rel-2',
      sourceAssetId: 'asset-gw',
      targetAssetId: 'asset-order',
      category: 'rpc_api',
      direction: 'unidirectional',
      shortLabel: 'gRPC :8080',
      properties: [
        { key: '协议', value: 'gRPC' },
        { key: 'QPS', value: '12,000' }
      ],
      lineStyle: 'solid'
    },
    'rel-3': {
      id: 'rel-3',
      sourceAssetId: 'asset-order',
      targetAssetId: 'asset-pay',
      category: 'rpc_api',
      direction: 'bidirectional',
      shortLabel: 'RPC :8090',
      properties: [{ key: '超时', value: '1500ms' }],
      lineStyle: 'solid'
    },
    'rel-4': {
      id: 'rel-4',
      sourceAssetId: 'asset-order',
      targetAssetId: 'asset-redis',
      category: 'data_flow',
      direction: 'bidirectional',
      shortLabel: 'TCP :6379',
      properties: [{ key: '连接池', value: '128' }],
      lineStyle: 'dashed'
    },
    'rel-5': {
      id: 'rel-5',
      sourceAssetId: 'asset-order',
      targetAssetId: 'asset-mysql',
      category: 'data_flow',
      direction: 'unidirectional',
      shortLabel: 'TCP :3306',
      properties: [{ key: '读写分离', value: '主写从读' }],
      lineStyle: 'solid'
    },
    'rel-6': {
      id: 'rel-6',
      sourceAssetId: 'asset-mod-fsm',
      targetAssetId: 'asset-mod-lock',
      category: 'dependency',
      direction: 'unidirectional',
      shortLabel: '预占校验',
      properties: [],
      lineStyle: 'dashed'
    },
    'rel-7': {
      id: 'rel-7',
      sourceAssetId: 'asset-mod-lock',
      targetAssetId: 'asset-redis',
      category: 'data_flow',
      direction: 'bidirectional',
      shortLabel: 'Lua :6379',
      properties: [{ key: '端口', value: '6379' }],
      lineStyle: 'dashed'
    }
  },
  canvases: {
    'canvas-root': {
      id: 'canvas-root',
      name: '全栈总架构',
      nodes: [
        { id: 'vn-fw', assetId: 'asset-fw', position: { x: 80, y: 80 } },
        { id: 'vn-gw', assetId: 'asset-gw', position: { x: 390, y: 80 } },
        {
          id: 'vn-host',
          assetId: 'asset-host',
          position: { x: 240, y: 250 },
          size: { width: 540, height: 220 }
        },
        {
          id: 'vn-order',
          assetId: 'asset-order',
          position: { x: 24, y: 64 },
          parentViewNodeId: 'vn-host'
        },
        {
          id: 'vn-pay',
          assetId: 'asset-pay',
          position: { x: 284, y: 64 },
          parentViewNodeId: 'vn-host'
        },
        { id: 'vn-redis', assetId: 'asset-redis', position: { x: 160, y: 520 } },
        { id: 'vn-mysql', assetId: 'asset-mysql', position: { x: 480, y: 520 } }
      ],
      edges: [
        { id: 've-1', relationId: 'rel-1', sourceViewNodeId: 'vn-fw', targetViewNodeId: 'vn-gw' },
        {
          id: 've-2',
          relationId: 'rel-2',
          sourceViewNodeId: 'vn-gw',
          targetViewNodeId: 'vn-order'
        },
        {
          id: 've-3',
          relationId: 'rel-3',
          sourceViewNodeId: 'vn-order',
          targetViewNodeId: 'vn-pay'
        },
        {
          id: 've-4',
          relationId: 'rel-4',
          sourceViewNodeId: 'vn-order',
          targetViewNodeId: 'vn-redis'
        },
        {
          id: 've-5',
          relationId: 'rel-5',
          sourceViewNodeId: 'vn-order',
          targetViewNodeId: 'vn-mysql'
        }
      ]
    },
    'canvas-order-inner': {
      id: 'canvas-order-inner',
      name: '订单中心服务 内部架构',
      parentAssetId: 'asset-order',
      nodes: [
        { id: 'vn-in-fsm', assetId: 'asset-mod-fsm', position: { x: 120, y: 120 } },
        { id: 'vn-in-lock', assetId: 'asset-mod-lock', position: { x: 420, y: 120 } },
        { id: 'vn-in-redis', assetId: 'asset-redis', position: { x: 270, y: 310 } }
      ],
      edges: [
        {
          id: 've-6',
          relationId: 'rel-6',
          sourceViewNodeId: 'vn-in-fsm',
          targetViewNodeId: 'vn-in-lock'
        },
        {
          id: 've-7',
          relationId: 'rel-7',
          sourceViewNodeId: 'vn-in-lock',
          targetViewNodeId: 'vn-in-redis'
        }
      ]
    }
  },
  bookmarks: [
    {
      id: 'bm-1',
      title: '1. 全栈分层总览',
      canvasId: 'canvas-root',
      renderMode: '3d-layered',
      camera3d: { position: [14, 15, 16], target: [0, 6, 0] }
    },
    {
      id: 'bm-2',
      title: '2. 沙盘部署与链路溯源',
      canvasId: 'canvas-root',
      renderMode: '3d-sandbox',
      camera3d: { position: [11, 10, 13], target: [0, 0.8, 0] },
      focusedAssetId: 'asset-order',
      traceHighlightAssetId: 'asset-order'
    },
    {
      id: 'bm-3',
      title: '3. 订单核心代码子图',
      canvasId: 'canvas-order-inner',
      renderMode: '3d-layered',
      camera3d: { position: [10, 16, 12], target: [0, 11, 0] }
    }
  ],
  scripts: [
    {
      id: 'script-demo-1',
      name: '核心交易高可用 4 幕演示',
      promptSummary: '自底向上总览架构分层，穿行核心交易链路并下钻至订单状态机',
      steps: [
        {
          id: 'step-1',
          order: 1,
          title: '全栈分层总览',
          canvasId: 'canvas-root',
          renderMode: '3d-layered',
          durationSec: 5,
          camera3d: { position: [14, 15, 16], target: [0, 6, 0] },
          narration:
            '首先从 3D 悬浮分层视角俯瞰核心交易平台，网络网关、计算宿主与存储集群职责边界清晰。'
        },
        {
          id: 'step-2',
          order: 2,
          title: '沙盘宿主承载',
          canvasId: 'canvas-root',
          renderMode: '3d-sandbox',
          durationSec: 6,
          camera3d: { position: [11, 8, 12], target: [0, 0.8, 0] },
          focusedAssetId: 'asset-host',
          highlightPropertyKeys: ['规格'],
          narration:
            '切换到 3D 微缩沙盘，订单与支付双核心服务共同部署在 Node-01 高性能物理宿主机内。'
        },
        {
          id: 'step-3',
          order: 3,
          title: '订单链路溯源',
          canvasId: 'canvas-root',
          renderMode: '3d-layered',
          durationSec: 6,
          camera3d: { position: [11, 13, 13], target: [0, 8, 0] },
          focusedAssetId: 'asset-order',
          traceHighlightAssetId: 'asset-order',
          highlightPropertyKeys: ['端口', '副本数'],
          narration:
            '点亮订单中心全链路：上游承接 API 网关流量，横向协同支付网关并双写 Redis 与 MySQL。'
        },
        {
          id: 'step-4',
          order: 4,
          title: '内部模块拆解',
          canvasId: 'canvas-order-inner',
          renderMode: '3d-layered',
          durationSec: 6,
          camera3d: { position: [10, 16, 12], target: [0, 11, 0] },
          focusedAssetId: 'asset-mod-fsm',
          highlightPropertyKeys: ['包路径'],
          narration:
            '下钻进入订单服务内部，状态机引擎驱动库存预占锁组件通过 Lua 原子校验 Redis 库存。'
        }
      ],
      createdAt: now,
      updatedAt: now
    }
  ],
  createdAt: now,
  updatedAt: now
}
