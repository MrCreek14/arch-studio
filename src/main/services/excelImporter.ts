import ExcelJS from 'exceljs'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { Readable } from 'node:stream'
import type {
  ExcelImportResult,
  ExcelSheetMapping,
  ExcelSheetPreview
} from '../../shared/ipc-channels'
import type {
  ArchLayer,
  DynamicProperty,
  Model3DPreset,
  ResourceTemplate,
  TemplateGroup
} from '../../shared/schema'
import type { TemplateRepo } from '../db/templateRepo'

interface ExtractedSheet {
  name: string
  headers: string[]
  rows: string[][]
}

const SENSITIVE_HEADER_RE =
  /密码|密钥|口令|私钥|公钥|凭证|token|secret|password|passwd|api.?key|access.?key|内网\s*ip|管理\s*ip|ip地址/i

function isCsvFile(filePath: string): boolean {
  return extname(filePath).toLowerCase() === '.csv'
}

async function loadWorkbook(filePath: string): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook()
  if (isCsvFile(filePath)) {
    const raw = await readFile(filePath, 'utf8')
    const text = raw.startsWith('\uFEFF') ? raw.slice(1) : raw
    const sheet = await workbook.csv.read(Readable.from([text]), { map: (value) => value })
    sheet.name = basename(filePath, extname(filePath)) || 'CSV'
    return workbook
  }
  await workbook.xlsx.readFile(filePath)
  return workbook
}

function stringifyCellValue(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value instanceof Date) {
    const iso = value.toISOString()
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso
  }
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText
        .map((part) => part.text ?? '')
        .join('')
        .trim()
    }
    if ('result' in value) {
      return stringifyCellValue(value.result as ExcelJS.CellValue)
    }
    if ('text' in value) {
      return typeof value.text === 'string'
        ? value.text.trim()
        : stringifyCellValue(value.text as ExcelJS.CellValue)
    }
    if ('hyperlink' in value && typeof value.hyperlink === 'string') {
      return value.hyperlink.trim()
    }
    if ('error' in value) {
      return ''
    }
  }
  return String(value).trim()
}

function extractSheetTable(sheet: ExcelJS.Worksheet): ExtractedSheet {
  const headerRow = sheet.getRow(1)
  const rawHeaders: string[] = []
  const maxHeaderCol = Math.max(headerRow.cellCount, sheet.columnCount)

  for (let col = 1; col <= maxHeaderCol; col += 1) {
    rawHeaders.push(stringifyCellValue(headerRow.getCell(col).value))
  }

  let lastNonEmpty = rawHeaders.length - 1
  while (lastNonEmpty >= 0 && rawHeaders[lastNonEmpty] === '') {
    lastNonEmpty -= 1
  }

  if (lastNonEmpty < 0) {
    return { name: sheet.name, headers: [], rows: [] }
  }

  const headers = rawHeaders
    .slice(0, lastNonEmpty + 1)
    .map((header, idx) => header || `列${idx + 1}`)

  const rows: string[][] = []
  for (let rowIdx = 2; rowIdx <= sheet.rowCount; rowIdx += 1) {
    const row = sheet.getRow(rowIdx)
    const values: string[] = []
    let hasContent = false
    for (let col = 1; col <= headers.length; col += 1) {
      const text = stringifyCellValue(row.getCell(col).value)
      if (text !== '') hasContent = true
      values.push(text)
    }
    if (hasContent) {
      rows.push(values)
    }
  }

  return { name: sheet.name, headers, rows }
}

export function parseArchLayer(raw: string, fallback: ArchLayer = 'application'): ArchLayer {
  const normalized = raw.trim().toLowerCase()
  if (!normalized) return fallback

  if (
    normalized === 'physical' ||
    /物理|机房|机柜|宿主机|物理机|服务器|硬件|存储阵列/.test(normalized)
  ) {
    return 'physical'
  }
  if (
    normalized === 'network' ||
    /网络|防火墙|交换机|路由|网关|负载|vip|slb|elb|waf/.test(normalized)
  ) {
    return 'network'
  }
  if (
    normalized === 'middleware' ||
    /中间件|数据库|缓存|消息|队列|注册中心|mysql|postgres|redis|kafka|rabbit|mq|es|elastic|nacos|etcd/.test(
      normalized
    )
  ) {
    return 'middleware'
  }
  if (
    normalized === 'application' ||
    /应用|服务|微服务|后端|前端|容器|业务|系统|接口/.test(normalized)
  ) {
    return 'application'
  }
  if (normalized === 'code' || /代码|模块|sdk|组件|调度|算法|lib/.test(normalized)) {
    return 'code'
  }
  if (normalized === 'custom' || /自定义|扩展|其他/.test(normalized)) {
    return 'custom'
  }

  return fallback
}

export function inferModel3DPreset(layer: ArchLayer, name: string): Model3DPreset {
  const lower = name.toLowerCase()
  if (/防火墙|waf|firewall/.test(lower)) return 'firewall'
  if (/负载|网关|nginx|gateway|lb|slb/.test(lower)) return 'load_balancer'
  if (/交换|路由|switch|router/.test(lower)) return 'switch_router'
  if (/机房|机柜|rack/.test(lower)) return 'server_rack'
  if (/缓存|redis|memcache/.test(lower)) return 'cache_node'
  if (/队列|kafka|rabbit|rocketmq|mq/.test(lower)) return 'message_queue'
  if (/库|mysql|postgres|oracle|mongo|tidb|db|sql/.test(lower)) return 'database'
  if (/集群|宿主机|容器区|zone/.test(lower)) return 'container_zone'

  switch (layer) {
    case 'physical':
      return 'physical_server'
    case 'network':
      return 'switch_router'
    case 'middleware':
      return 'database'
    case 'application':
      return 'service_box'
    case 'code':
      return 'code_module'
    case 'custom':
    default:
      return 'service_box'
  }
}

export async function previewExcel(filePath: string): Promise<ExcelSheetPreview[]> {
  const workbook = await loadWorkbook(filePath)
  const previews: ExcelSheetPreview[] = []

  for (const sheet of workbook.worksheets) {
    const extracted = extractSheetTable(sheet)
    if (extracted.headers.length === 0) continue
    previews.push({
      name: extracted.name,
      headers: extracted.headers,
      sampleRows: extracted.rows.slice(0, 3),
      rowCount: extracted.rows.length
    })
  }

  return previews
}

export async function importExcelSheets(
  filePath: string,
  mappings: ExcelSheetMapping[],
  repo: TemplateRepo
): Promise<ExcelImportResult> {
  if (mappings.length === 0) {
    throw new Error('请至少选择一个工作表进行导入')
  }

  const workbook = await loadWorkbook(filePath)
  const sourceFileName = basename(filePath)
  const sourceStem = basename(filePath, extname(filePath))
  const csvMode = isCsvFile(filePath)
  const now = new Date().toISOString()

  const batches: Array<{ group: TemplateGroup; resources: ResourceTemplate[] }> = []

  for (const mapping of mappings) {
    const sheet = csvMode
      ? workbook.worksheets[0]
      : workbook.worksheets.find((item) => item.name === mapping.sheetName)
    if (!sheet) {
      throw new Error(`未找到工作表「${mapping.sheetName}」`)
    }

    const extracted = extractSheetTable(sheet)
    if (extracted.headers.length === 0) {
      throw new Error(`工作表「${mapping.sheetName}」缺少表头`)
    }
    if (mapping.nameColumn < 0 || mapping.nameColumn >= extracted.headers.length) {
      throw new Error(`工作表「${mapping.sheetName}」的名称列映射无效`)
    }

    const groupId = randomUUID()
    const defaultGroupName = csvMode ? sourceStem : `${sourceStem} - ${extracted.name}`
    const group: TemplateGroup = {
      id: groupId,
      name: mapping.groupName?.trim() || defaultGroupName,
      sourceFileName,
      sheetName: extracted.name,
      createdAt: now,
      updatedAt: now
    }

    const fallbackLayer = mapping.defaultLayer ?? 'application'
    const resources: ResourceTemplate[] = []

    for (const row of extracted.rows) {
      const name = (row[mapping.nameColumn] ?? '').trim()
      if (!name) continue

      const rawLayer =
        mapping.layerColumn !== undefined && mapping.layerColumn >= 0
          ? (row[mapping.layerColumn] ?? '')
          : ''
      const layer = parseArchLayer(rawLayer, fallbackLayer)
      const summary =
        mapping.summaryColumn !== undefined && mapping.summaryColumn >= 0
          ? (row[mapping.summaryColumn] ?? '').trim()
          : ''

      const defaultProperties: DynamicProperty[] = []
      for (let colIdx = 0; colIdx < extracted.headers.length; colIdx += 1) {
        if (
          colIdx === mapping.nameColumn ||
          colIdx === mapping.layerColumn ||
          colIdx === mapping.summaryColumn
        ) {
          continue
        }
        const key = extracted.headers[colIdx]
        const value = row[colIdx] ?? ''
        const sensitive = SENSITIVE_HEADER_RE.test(key)
        defaultProperties.push(sensitive ? { key, value, sensitive: true } : { key, value })
      }

      const nonEmptyKeys = defaultProperties
        .filter((item) => item.value !== '')
        .map((item) => item.key)
      const fallbackKeys = defaultProperties.map((item) => item.key)
      const visibleCandidates = nonEmptyKeys.length > 0 ? nonEmptyKeys : fallbackKeys
      const defaultVisibleKeys = Array.from(new Set(visibleCandidates)).slice(0, 2)

      resources.push({
        id: randomUUID(),
        groupId,
        name,
        layer,
        summary,
        defaultProperties,
        defaultVisibleKeys,
        model3dPreset: inferModel3DPreset(layer, name),
        isContainerByDefault: layer === 'physical' || /机房|机柜|宿主机|集群/.test(name),
        createdAt: now,
        updatedAt: now
      })
    }

    batches.push({ group, resources })
  }

  return repo.saveImportBatch(batches)
}
