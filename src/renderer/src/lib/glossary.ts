export interface GlossaryEntry {
  term: string
  plainMeaning: string
}

export const ARCH_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'WAF',
    plainMeaning: '网站应用防火墙：拦截恶意爬虫、注入攻击等外部网络威胁的入口安检门。'
  },
  {
    term: 'Nginx',
    plainMeaning: '高性能反向代理与流量分发网关，负责把外部访问平稳分配给后端服务器。'
  },
  { term: '网关', plainMeaning: '系统统一出入口，集中处理身份鉴权、限流保护与路由转发。' },
  { term: '负载均衡', plainMeaning: '将大量并发请求均匀分发给多台服务器，防止单台机器过载崩溃。' },
  { term: 'VIP', plainMeaning: '虚拟浮动 IP 地址，主节点故障时会自动漂移到备机，实现无感切换。' },
  {
    term: 'GSLB',
    plainMeaning: '全局流量调度：当某地机房故障时，自动将用户访问引导至另一城市的备用机房。'
  },
  {
    term: 'DMZ',
    plainMeaning: '隔离缓冲区：放置对外暴露的网关，隔离公网与内部核心数据库，降低渗透风险。'
  },
  { term: 'VPC', plainMeaning: '专属虚拟私有网络：在云上划出的独立隔离网段，外部无法直接访问。' },
  {
    term: 'Redis',
    plainMeaning: '高速内存缓存中间件，把热点数据放在内存里，让页面秒开并减轻数据库压力。'
  },
  { term: '哨兵', plainMeaning: '自动监控主备健康状态的守护组件，主库故障时自动推举新主库接管。' },
  {
    term: 'Kafka',
    plainMeaning: '高吞吐异步消息队列，在秒杀或高峰期先接住海量订单再匀速消化，防止雪崩。'
  },
  {
    term: '消息队列',
    plainMeaning: '系统间的缓冲快递站，把耗时操作改为异步通知，提高系统抗峰能力。'
  },
  { term: 'MySQL', plainMeaning: '主流关系型数据库，用于强一致性持久化保存订单、账务与用户信息。' },
  {
    term: '主从',
    plainMeaning: '一台主库负责写入，多台从库实时同步并分担读取，主库故障时可切换顶替。'
  },
  {
    term: '双活',
    plainMeaning: '两套机房或集群同时承担业务流量，任意一方中断时另一方 100% 无感接管。'
  },
  {
    term: '微服务',
    plainMeaning: '把庞大系统拆分成订单、支付等独立小模块，互不拖累且可按需单独扩容。'
  },
  {
    term: 'K8s',
    plainMeaning: 'Kubernetes 容器调度平台：自动管理应用副本数量，节点宕机时自动拉起替代实例。'
  },
  {
    term: '容器',
    plainMeaning: '轻量化标准运行沙盒，确保软件在开发、测试和生产环境表现完全一致。'
  },
  { term: 'SSE', plainMeaning: '服务端单向流式推送通道，常用于 AI 逐字输出或实时状态播报。' },
  { term: 'gRPC', plainMeaning: '高性能内部微服务通信协议，比传统网页接口传输更快、开销更低。' },
  { term: 'HTTPS', plainMeaning: '全程加密的网页通信协议，防止传输中的数据被窃听或篡改。' },
  { term: 'RTO', plainMeaning: '故障恢复时间目标：发生灾难后业务从中断到恢复运行的最大允许时长。' },
  {
    term: 'RPO',
    plainMeaning: '数据恢复点目标：发生故障时最多允许丢失多少时间的数据（0 代表零丢失）。'
  },
  {
    term: 'RAG',
    plainMeaning: '检索增强生成：先从企业私有文档库查出依据，再交由大模型整合回答，减少编造。'
  },
  {
    term: '向量数据库',
    plainMeaning: '专门按语义相似度快速检索文档、图片与知识片段的 AI 专用数据库。'
  },
  {
    term: 'OPC-UA',
    plainMeaning: '工业设备标准通信协议，用于从车间 PLC 和传感器安全采集生产数据。'
  },
  {
    term: 'MQTT',
    plainMeaning: '轻量级物联网通信协议，适合百万级终端设备在弱网环境下保持长连接上报。'
  },
  { term: 'OEE', plainMeaning: '设备综合效率，衡量工业产线时间利用率、性能与良品率的核心指标。' }
]

export function findGlossaryMatches(
  text: string,
  extraGlossary?: Record<string, string>
): GlossaryEntry[] {
  if (!text) return []
  const merged: GlossaryEntry[] = [...ARCH_GLOSSARY]
  if (extraGlossary) {
    for (const [term, plainMeaning] of Object.entries(extraGlossary)) {
      if (term.trim() && plainMeaning.trim()) {
        merged.unshift({ term: term.trim(), plainMeaning: plainMeaning.trim() })
      }
    }
  }
  const seen = new Set<string>()
  const lower = text.toLowerCase()
  const matches: GlossaryEntry[] = []
  for (const entry of merged) {
    const key = entry.term.toLowerCase()
    if (seen.has(key)) continue
    if (lower.includes(key)) {
      seen.add(key)
      matches.push(entry)
    }
  }
  return matches
}
