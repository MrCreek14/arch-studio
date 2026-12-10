import JSZip from 'jszip'
import { readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { CURRENT_SCHEMA_VERSION, type ArchProjectFile } from '../../shared/schema'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateProjectFile(raw: unknown): ArchProjectFile {
  if (!isPlainObject(raw)) {
    throw new Error('方案文件格式无效')
  }
  if (typeof raw.schemaVersion !== 'string' || !raw.schemaVersion.trim()) {
    throw new Error('方案文件缺少版本信息')
  }
  if (typeof raw.projectId !== 'string' || !raw.projectId.trim()) {
    throw new Error('方案文件缺少方案标识')
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new Error('方案文件缺少方案名称')
  }
  if (typeof raw.rootCanvasId !== 'string' || !raw.rootCanvasId.trim()) {
    throw new Error('方案文件缺少主画布标识')
  }
  if (!isPlainObject(raw.assets) || !isPlainObject(raw.relations) || !isPlainObject(raw.canvases)) {
    throw new Error('方案数据结构不完整')
  }

  const rootCanvas = raw.canvases[raw.rootCanvasId]
  if (
    !isPlainObject(rootCanvas) ||
    !Array.isArray(rootCanvas.nodes) ||
    !Array.isArray(rootCanvas.edges)
  ) {
    throw new Error('方案文件缺少有效的主画布内容')
  }

  for (const [assetId, asset] of Object.entries(raw.assets)) {
    if (
      !isPlainObject(asset) ||
      asset.id !== assetId ||
      typeof asset.name !== 'string' ||
      typeof asset.summary !== 'string' ||
      typeof asset.layer !== 'string' ||
      !['physical', 'network', 'middleware', 'application', 'code', 'custom'].includes(
        asset.layer
      ) ||
      !Array.isArray(asset.visibleKeys) ||
      asset.visibleKeys.some((key) => typeof key !== 'string') ||
      !Array.isArray(asset.properties) ||
      asset.properties.some(
        (prop) =>
          !isPlainObject(prop) || typeof prop.key !== 'string' || typeof prop.value !== 'string'
      )
    ) {
      throw new Error(`方案文件包含无效资源（${assetId}）`)
    }
  }

  for (const [canvasId, canvas] of Object.entries(raw.canvases)) {
    if (!isPlainObject(canvas) || !Array.isArray(canvas.nodes) || !Array.isArray(canvas.edges)) {
      throw new Error(`画布「${canvasId}」结构无效`)
    }
    for (const node of canvas.nodes) {
      if (
        !isPlainObject(node) ||
        typeof node.id !== 'string' ||
        typeof node.assetId !== 'string' ||
        !isPlainObject(node.position) ||
        typeof node.position.x !== 'number' ||
        typeof node.position.y !== 'number'
      ) {
        throw new Error(`画布「${canvasId}」包含无效节点`)
      }
      if (!isPlainObject(raw.assets[node.assetId])) {
        throw new Error(`画布「${canvasId}」引用了不存在的资源（${node.assetId}）`)
      }
    }
  }

  return {
    ...(raw as unknown as ArchProjectFile),
    bookmarks: Array.isArray(raw.bookmarks) ? (raw.bookmarks as ArchProjectFile['bookmarks']) : [],
    scripts: Array.isArray(raw.scripts) ? (raw.scripts as ArchProjectFile['scripts']) : [],
    perspectives: Array.isArray(raw.perspectives)
      ? (raw.perspectives as ArchProjectFile['perspectives'])
      : undefined,
    glossary: isPlainObject(raw.glossary)
      ? (raw.glossary as ArchProjectFile['glossary'])
      : undefined
  }
}

export async function writeProjectFile(filePath: string, project: ArchProjectFile): Promise<void> {
  const validated = validateProjectFile(project)
  const normalized: ArchProjectFile = {
    ...validated,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: new Date().toISOString()
  }

  const zip = new JSZip()
  zip.file('project.json', JSON.stringify(normalized, null, 2))
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        format: 'archx',
        app: '层构 Stratum',
        schemaVersion: normalized.schemaVersion,
        savedAt: normalized.updatedAt
      },
      null,
      2
    )
  )

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  })

  const tempPath = `${filePath}.tmp`
  try {
    await writeFile(tempPath, buffer)
    await rename(tempPath, filePath)
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw error
  }
}

export async function readProjectFile(filePath: string): Promise<ArchProjectFile> {
  const buffer = await readFile(filePath)
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(buffer)
  } catch {
    throw new Error('所选文件不是有效的 .archx 工程包')
  }

  const entry = zip.file('project.json')
  if (!entry) {
    throw new Error('.archx 工程包内缺少 project.json')
  }

  let parsed: unknown
  try {
    const jsonText = await entry.async('string')
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('工程包内的 project.json 解析失败')
  }

  return validateProjectFile(parsed)
}
