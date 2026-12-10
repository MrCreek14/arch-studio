import { BrowserWindow } from 'electron'
import ExcelJS from 'exceljs'
import { randomUUID } from 'node:crypto'
import { rename, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PdfExportPayload } from '../../shared/ipc-channels'
import { sanitizeProjectForDelivery } from '../../shared/redactor'
import type {
  ArchLayer,
  ArchProjectFile,
  AssetEntity,
  RelationCategory,
  RelationEntity
} from '../../shared/schema'

const LAYER_LABELS: Record<ArchLayer, string> = {
  physical: '物理基础设施',
  network: '网络与安全',
  middleware: '中间件与存储',
  application: '应用与服务',
  code: '代码与模块',
  custom: '自定义分组'
}

const RELATION_CATEGORY_LABELS: Record<RelationCategory, string> = {
  network: '网络与防火墙',
  rpc_api: '服务接口调用',
  data_flow: '数据流转同步',
  deployment: '部署承载关系',
  dependency: '代码组件依赖'
}

const DIRECTION_LABELS: Record<RelationEntity['direction'], string> = {
  unidirectional: '单向 →',
  bidirectional: '双向 ↔'
}

function getAssetRefCountMap(project: ArchProjectFile): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const canvas of Object.values(project.canvases)) {
    for (const node of canvas.nodes) {
      counts[node.assetId] = (counts[node.assetId] ?? 0) + 1
    }
  }
  return counts
}

function getHostedModulesMap(project: ArchProjectFile): Record<string, string[]> {
  const map: Record<string, string[]> = {}
  for (const asset of Object.values(project.assets)) {
    if (!asset.deployedOnAssetId) continue
    const list = map[asset.deployedOnAssetId] ?? []
    list.push(asset.name)
    map[asset.deployedOnAssetId] = list
  }
  return map
}

function extractAssetIp(asset?: AssetEntity, project?: ArchProjectFile): string {
  const visited = new Set<string>()
  let cursor = asset
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id)
    const preferred = cursor.properties.find((prop) =>
      /^(内网\s*ip|管理\s*ip|ip地址|ip|host|主机地址)$/i.test(prop.key.trim())
    )
    if (preferred?.value) return preferred.value
    const fuzzy = cursor.properties.find((prop) => prop.value && /ip|地址|vip|host/i.test(prop.key))
    if (fuzzy?.value) return fuzzy.value
    cursor =
      cursor.deployedOnAssetId && project ? project.assets[cursor.deployedOnAssetId] : undefined
  }
  return ''
}

function isNetworkMatrixRelation(relation: RelationEntity): boolean {
  if (relation.category === 'network') return true
  if (/\b(tcp|udp|http|https|ssh|grpc)\b|:\d+/i.test(relation.shortLabel)) return true
  return relation.properties.some((prop) =>
    /协议|端口|protocol|port|防火墙|策略|网段/i.test(prop.key)
  )
}

function collectPropertyKeys(items: Array<{ properties: Array<{ key: string }> }>): string[] {
  const seen = new Set<string>()
  const keys: string[] = []
  for (const item of items) {
    for (const prop of item.properties) {
      const k = prop.key.trim()
      if (!k || seen.has(k)) continue
      seen.add(k)
      keys.push(k)
    }
  }
  return keys
}

function measureDisplayWidth(text: string): number {
  let width = 0
  for (const ch of text) {
    width += ch.charCodeAt(0) > 127 ? 2 : 1
  }
  return width
}

function styleWorksheet(sheet: ExcelJS.Worksheet): void {
  sheet.views = [{ state: 'frozen', ySplit: 1 }]

  const headerRow = sheet.getRow(1)
  headerRow.height = 24
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 11, color: { argb: 'FF0F172A' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
    }
  })

  sheet.eachRow((row, rowNum) => {
    if (rowNum === 1) return
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { size: 10, color: { argb: 'FF1E293B' } }
      cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      }
    })
  })

  for (let colIdx = 1; colIdx <= sheet.columnCount; colIdx += 1) {
    const column = sheet.getColumn(colIdx)
    let maxLen = 10
    column.eachCell({ includeEmpty: true }, (cell) => {
      const value = cell.value === null || cell.value === undefined ? '' : String(cell.value)
      for (const line of value.split('\n')) {
        maxLen = Math.max(maxLen, measureDisplayWidth(line) + 3)
      }
    })
    column.width = Math.min(Math.max(maxLen, 12), 44)
  }
}

async function atomicWriteFile(filePath: string, content: Buffer | Uint8Array): Promise<void> {
  const tempPath = `${filePath}.tmp`
  try {
    await writeFile(tempPath, content)
    await rename(tempPath, filePath)
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw error
  }
}

export async function exportProjectExcel(
  filePath: string,
  project: ArchProjectFile
): Promise<void> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = '层构 Stratum'
  workbook.created = new Date()

  // 严格直接遍历 project.assets 与 project.relations，天然去重
  const assets = Object.values(project.assets)
  const relations = Object.values(project.relations)
  const refCounts = getAssetRefCountMap(project)
  const hostedMap = getHostedModulesMap(project)

  // Sheet 1: 全栈资源资产汇总
  const assetSheet = workbook.addWorksheet('全栈资源资产汇总')
  const assetDynamicKeys = collectPropertyKeys(assets)
  assetSheet.addRow([
    '资产名称',
    '所属层级',
    '简要作用',
    '部署宿主机',
    '承载子模块',
    '跨图引用次数',
    '来源模板',
    ...assetDynamicKeys
  ])

  for (const asset of assets) {
    const propMap = new Map(asset.properties.map((prop) => [prop.key.trim(), prop.value]))
    const hostName = asset.deployedOnAssetId
      ? (project.assets[asset.deployedOnAssetId]?.name ?? '')
      : ''
    const hostedModules = (hostedMap[asset.id] ?? []).join('、')
    assetSheet.addRow([
      asset.name,
      LAYER_LABELS[asset.layer] ?? asset.layer,
      asset.summary,
      hostName,
      hostedModules,
      refCounts[asset.id] ?? 0,
      asset.provenance?.templateName ?? '',
      ...assetDynamicKeys.map((key) => propMap.get(key) ?? '')
    ])
  }
  styleWorksheet(assetSheet)

  // Sheet 2: 网络与防火墙端口矩阵
  const netRelations = relations.filter(isNetworkMatrixRelation)
  const netSheet = workbook.addWorksheet('网络与防火墙端口矩阵')
  const netDynamicKeys = collectPropertyKeys(netRelations)
  netSheet.addRow([
    '源资产',
    '源IP',
    '目标资产',
    '目标IP',
    '通信方向',
    '摘要标签',
    ...netDynamicKeys
  ])

  for (const rel of netRelations) {
    const src = project.assets[rel.sourceAssetId]
    const dst = project.assets[rel.targetAssetId]
    const propMap = new Map(rel.properties.map((prop) => [prop.key.trim(), prop.value]))
    netSheet.addRow([
      src?.name ?? rel.sourceAssetId,
      extractAssetIp(src, project),
      dst?.name ?? rel.targetAssetId,
      extractAssetIp(dst, project),
      DIRECTION_LABELS[rel.direction] ?? rel.direction,
      rel.shortLabel,
      ...netDynamicKeys.map((key) => propMap.get(key) ?? '')
    ])
  }
  styleWorksheet(netSheet)

  // Sheet 3: 系统服务调用与依赖清单
  const serviceRelations = relations.filter(
    (rel) =>
      rel.category === 'rpc_api' || rel.category === 'data_flow' || rel.category === 'dependency'
  )
  const serviceSheet = workbook.addWorksheet('系统服务调用与依赖清单')
  const serviceDynamicKeys = collectPropertyKeys(serviceRelations)
  serviceSheet.addRow([
    '源资产',
    '源层级',
    '目标资产',
    '目标层级',
    '关系类型',
    '通信方向',
    '摘要标签',
    ...serviceDynamicKeys
  ])

  for (const rel of serviceRelations) {
    const src = project.assets[rel.sourceAssetId]
    const dst = project.assets[rel.targetAssetId]
    const propMap = new Map(rel.properties.map((prop) => [prop.key.trim(), prop.value]))
    serviceSheet.addRow([
      src?.name ?? rel.sourceAssetId,
      src ? (LAYER_LABELS[src.layer] ?? src.layer) : '',
      dst?.name ?? rel.targetAssetId,
      dst ? (LAYER_LABELS[dst.layer] ?? dst.layer) : '',
      RELATION_CATEGORY_LABELS[rel.category] ?? rel.category,
      DIRECTION_LABELS[rel.direction] ?? rel.direction,
      rel.shortLabel,
      ...serviceDynamicKeys.map((key) => propMap.get(key) ?? '')
    ])
  }
  styleWorksheet(serviceSheet)

  const buffer = await workbook.xlsx.writeBuffer()
  await atomicWriteFile(filePath, Buffer.from(buffer))
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function buildPdfReportHtml(payload: PdfExportPayload): string {
  const { project, captures } = payload
  const assets = Object.values(project.assets)
  const relations = Object.values(project.relations)
  const netRelations = relations.filter(isNetworkMatrixRelation)
  const hostedMap = getHostedModulesMap(project)
  const exportedAt = new Date().toLocaleString('zh-CN', { hour12: false })

  const layerCounts = (Object.keys(LAYER_LABELS) as ArchLayer[])
    .map((layer) => ({
      label: LAYER_LABELS[layer],
      count: assets.filter((asset) => asset.layer === layer).length
    }))
    .filter((item) => item.count > 0)

  const capturesHtml = captures
    .map(
      (cap) => `
      <section class="diagram-section">
        <h2>架构视图：${escapeHtml(cap.canvasName)}</h2>
        <div class="diagram-frame">
          <img src="${escapeHtml(cap.dataUrl)}" alt="${escapeHtml(cap.canvasName)}" />
        </div>
      </section>
    `
    )
    .join('\n')

  const assetRowsHtml = assets
    .map((asset) => {
      const hostName = asset.deployedOnAssetId
        ? (project.assets[asset.deployedOnAssetId]?.name ?? '')
        : ''
      const hostedNames = (hostedMap[asset.id] ?? []).join('、')
      const attrs = asset.properties
        .slice(0, 6)
        .map(
          (prop) =>
            `<span class="prop-chip">${escapeHtml(prop.key)}: <code>${escapeHtml(prop.value || '—')}</code></span>`
        )
        .join(' ')
      return `
        <tr>
          <td><strong>${escapeHtml(asset.name)}</strong></td>
          <td>${escapeHtml(LAYER_LABELS[asset.layer] ?? asset.layer)}</td>
          <td>${escapeHtml(asset.summary || '—')}</td>
          <td>${escapeHtml(hostName || (hostedNames ? `承载：${hostedNames}` : '—'))}</td>
          <td>${attrs || '—'}</td>
        </tr>
      `
    })
    .join('\n')

  const netRowsHtml = netRelations
    .map((rel) => {
      const src = project.assets[rel.sourceAssetId]
      const dst = project.assets[rel.targetAssetId]
      const extra = rel.properties
        .map((prop) => `${escapeHtml(prop.key)}=${escapeHtml(prop.value)}`)
        .join('；')
      return `
        <tr>
          <td>${escapeHtml(src?.name ?? rel.sourceAssetId)}</td>
          <td class="mono">${escapeHtml(extractAssetIp(src, project) || '—')}</td>
          <td>${escapeHtml(dst?.name ?? rel.targetAssetId)}</td>
          <td class="mono">${escapeHtml(extractAssetIp(dst, project) || '—')}</td>
          <td>${escapeHtml(DIRECTION_LABELS[rel.direction] ?? rel.direction)}</td>
          <td class="mono">${escapeHtml(rel.shortLabel || '—')}</td>
          <td>${extra || '—'}</td>
        </tr>
      `
    })
    .join('\n')

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(project.name)} - 架构设计方案书</title>
  <style>
    @page { size: A4 landscape; margin: 14mm 14mm 16mm 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #0f172a;
      background: #ffffff;
      font-family: "Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif;
      font-size: 11px;
      line-height: 1.5;
    }
    .mono, code {
      font-family: "Cascadia Mono", "JetBrains Mono", Consolas, monospace;
      font-size: 10px;
    }
    .cover {
      border: 1px solid #e2e8f0;
      border-top: 4px solid #2563eb;
      border-radius: 8px;
      padding: 20px 24px;
      margin-bottom: 18px;
      background: #f8fafc;
    }
    .cover-brand {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 10px;
      color: #475569;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
    }
    .report-footer {
      margin-top: 18px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      text-align: right;
      color: #64748b;
      font-size: 10px;
    }
    .cover h1 {
      margin: 0 0 6px 0;
      font-size: 22px;
      color: #0f172a;
    }
    .meta {
      color: #475569;
      font-size: 11px;
    }
    .stats {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 14px;
    }
    .stat-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 8px 14px;
      min-width: 110px;
    }
    .stat-label { color: #64748b; font-size: 10px; }
    .stat-val { font-size: 16px; font-weight: 700; color: #0f172a; }
    h2 {
      margin: 16px 0 8px 0;
      font-size: 14px;
      color: #0f172a;
      border-left: 3px solid #2563eb;
      padding-left: 8px;
    }
    .diagram-section { page-break-inside: avoid; margin-bottom: 18px; }
    .diagram-frame {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px;
      background: #f8fafc;
      text-align: center;
    }
    .diagram-frame img {
      max-width: 100%;
      max-height: 145mm;
      object-fit: contain;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 16px;
      font-size: 10.5px;
    }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
      word-break: break-word;
    }
    th {
      background: #f1f5f9;
      color: #0f172a;
      font-weight: 600;
    }
    .prop-chip {
      display: inline-block;
      margin: 1px 4px 1px 0;
      padding: 1px 5px;
      border-radius: 4px;
      background: #f1f5f9;
      font-size: 10px;
    }
  </style>
</head>
<body>
  <section class="cover">
    <div class="cover-brand">
      <svg width="18" height="18" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M32 34L54 45L32 56L10 45L32 34Z" fill="#E2E8F0" stroke="#64748B" stroke-width="2.6" stroke-linejoin="round" />
        <path d="M32 21L54 32L32 43L10 32L32 21Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.6" stroke-linejoin="round" />
        <path d="M32 8L54 19L32 30L10 19L32 8Z" fill="#EFF6FF" stroke="#2563EB" stroke-width="2.6" stroke-linejoin="round" />
        <circle cx="32" cy="19" r="3.2" fill="#2563EB" />
      </svg>
      <span>层构 Stratum · 全栈架构方案书</span>
    </div>
    <h1>${escapeHtml(project.name)} · 全栈架构方案书</h1>
    <div class="meta">生成时间：${escapeHtml(exportedAt)} ｜ 画布数量：${Object.keys(project.canvases).length} ｜ 架构资产：${assets.length} ｜ 链路关系：${relations.length}</div>
    <div class="stats">
      ${layerCounts
        .map(
          (item) =>
            `<div class="stat-card"><div class="stat-label">${escapeHtml(item.label)}</div><div class="stat-val">${item.count}</div></div>`
        )
        .join('')}
    </div>
  </section>

  ${capturesHtml}

  <section>
    <h2>核心资源资产明细（已去重，共 ${assets.length} 项）</h2>
    <table>
      <thead>
        <tr>
          <th style="width:16%">资源名称</th>
          <th style="width:12%">所属层级</th>
          <th style="width:20%">简要作用</th>
          <th style="width:16%">部署归属 / 承载</th>
          <th style="width:36%">关键属性</th>
        </tr>
      </thead>
      <tbody>
        ${assetRowsHtml || '<tr><td colspan="5">暂无资产</td></tr>'}
      </tbody>
    </table>
  </section>

  <section>
    <h2>网络与防火墙端口矩阵（共 ${netRelations.length} 条）</h2>
    <table>
      <thead>
        <tr>
          <th style="width:14%">源资产</th>
          <th style="width:12%">源 IP</th>
          <th style="width:14%">目标资产</th>
          <th style="width:12%">目标 IP</th>
          <th style="width:8%">方向</th>
          <th style="width:14%">摘要标签</th>
          <th style="width:26%">协议与策略详情</th>
        </tr>
      </thead>
      <tbody>
        ${netRowsHtml || '<tr><td colspan="7">暂无网络端口策略</td></tr>'}
      </tbody>
    </table>
  </section>
  <footer class="report-footer">由 层构 Stratum 生成 · ${escapeHtml(exportedAt)}</footer>
</body>
</html>`
}

export async function exportProjectPdf(filePath: string, payload: PdfExportPayload): Promise<void> {
  const effectivePayload: PdfExportPayload = payload.redactSensitive
    ? { ...payload, project: sanitizeProjectForDelivery(payload.project) }
    : payload
  const html = buildPdfReportHtml(effectivePayload)
  const tempHtmlPath = join(tmpdir(), `archstudio-report-${randomUUID()}.html`)
  let printWindow: BrowserWindow | null = null

  try {
    await writeFile(tempHtmlPath, html, 'utf8')
    printWindow = new BrowserWindow({
      show: false,
      width: 1400,
      height: 900,
      backgroundColor: '#ffffff',
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: false
      }
    })
    await printWindow.loadFile(tempHtmlPath)
    const pdfBuffer = await printWindow.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      landscape: true
    })
    await atomicWriteFile(filePath, pdfBuffer)
  } finally {
    if (printWindow && !printWindow.isDestroyed()) {
      printWindow.destroy()
    }
    await unlink(tempHtmlPath).catch(() => undefined)
  }
}
