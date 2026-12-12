import { app } from 'electron'
import { constants } from 'node:fs'
import { access, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { HtmlExportPayload } from '../../shared/ipc-channels'
import { sanitizeProjectForDelivery } from '../../shared/redactor'
import type { ArchProjectFile, AssetEntity, CanvasView } from '../../shared/schema'

const PAYLOAD_PLACEHOLDER = '/*__ARCH_PAYLOAD_PLACEHOLDER__*/ null'

async function resolvePlayerTemplatePath(): Promise<string> {
  const candidates = [
    join(process.resourcesPath, 'standalone-player.html'),
    join(process.resourcesPath, 'app.asar.unpacked', 'resources', 'standalone-player.html'),
    join(app.getAppPath(), 'resources', 'standalone-player.html'),
    resolve(__dirname, '../../resources/standalone-player.html'),
    resolve(process.cwd(), 'resources/standalone-player.html')
  ]

  for (const candidate of candidates) {
    try {
      await access(candidate, constants.R_OK)
      return candidate
    } catch {
      continue
    }
  }

  throw new Error(
    '未找到独立 HTML 播放器模板（resources/standalone-player.html），请先执行 pnpm run build:player 构建模板。'
  )
}

function filterProjectForExport(
  project: ArchProjectFile,
  includeSubCanvases: boolean
): ArchProjectFile {
  if (includeSubCanvases) return project

  const keepCanvasIds = new Set<string>([project.rootCanvasId])
  for (const bm of project.bookmarks) {
    if (project.canvases[bm.canvasId]) {
      keepCanvasIds.add(bm.canvasId)
    }
  }
  for (const script of project.scripts) {
    for (const step of script.steps) {
      if (project.canvases[step.canvasId]) {
        keepCanvasIds.add(step.canvasId)
      }
    }
  }

  const nextCanvases: Record<string, CanvasView> = {}
  const keepAssetIds = new Set<string>()
  const keepRelationIds = new Set<string>()
  for (const cid of keepCanvasIds) {
    const canvas = project.canvases[cid]
    nextCanvases[cid] = canvas
    for (const node of canvas.nodes) keepAssetIds.add(node.assetId)
    for (const edge of canvas.edges) keepRelationIds.add(edge.relationId)
  }
  for (const view of [...project.bookmarks, ...project.scripts.flatMap((script) => script.steps)]) {
    if (view.focusedAssetId) keepAssetIds.add(view.focusedAssetId)
    if (view.traceHighlightAssetId) keepAssetIds.add(view.traceHighlightAssetId)
    if (
      'focusedRelationId' in view &&
      typeof view.focusedRelationId === 'string' &&
      view.focusedRelationId
    ) {
      keepRelationIds.add(view.focusedRelationId)
    }
  }
  for (const metric of project.executiveOverview?.slaMetrics ?? []) {
    for (const id of metric.linkedAssetIds ?? []) keepAssetIds.add(id)
  }
  for (const drill of project.drills ?? []) {
    for (const id of [...drill.targetAssetIds, ...(drill.failoverAssetIds ?? [])])
      keepAssetIds.add(id)
    for (const id of [...(drill.brokenRelationIds ?? []), ...(drill.rerouteRelationIds ?? [])])
      keepRelationIds.add(id)
  }
  const nextRelations = Object.fromEntries(
    Object.entries(project.relations).filter(([id]) => keepRelationIds.has(id))
  )
  for (const rel of Object.values(nextRelations)) {
    keepAssetIds.add(rel.sourceAssetId)
    keepAssetIds.add(rel.targetAssetId)
  }

  const nextAssets: Record<string, AssetEntity> = {}
  for (const [aid, asset] of Object.entries(project.assets)) {
    if (!keepAssetIds.has(aid)) continue
    if (asset.childCanvasId && !keepCanvasIds.has(asset.childCanvasId)) {
      nextAssets[aid] = { ...asset, childCanvasId: undefined }
    } else {
      nextAssets[aid] = asset
    }
  }

  return {
    ...project,
    assets: nextAssets,
    relations: nextRelations,
    canvases: nextCanvases
  }
}

function escapeHtmlText(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function serializePayloadForInlineScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/<\/script/gi, '<\\/script')
    .replace(/<!--/g, '<\\!--')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export async function exportProjectHtml(
  filePath: string,
  payload: HtmlExportPayload
): Promise<void> {
  const templatePath = await resolvePlayerTemplatePath()
  const template = await readFile(templatePath, 'utf8')

  if (!template.includes(PAYLOAD_PLACEHOLDER)) {
    throw new Error('播放器模板缺少数据注入占位符，请重新执行 pnpm run build:player。')
  }

  const includeSubCanvases = payload.includeSubCanvases !== false
  const baseProject = payload.redactSensitive
    ? sanitizeProjectForDelivery(payload.project)
    : payload.project
  const filteredProject = filterProjectForExport(baseProject, includeSubCanvases)
  const titleText = payload.title?.trim() || `${filteredProject.name || '架构方案'} · 交互演示`

  const safeJson = serializePayloadForInlineScript({
    project: filteredProject,
    defaultRenderMode: payload.defaultRenderMode,
    title: titleText,
    defaultToScript: Boolean(payload.defaultToScript),
    theme: payload.theme ?? 'light',
    executiveMode: Boolean(payload.executiveMode),
    brandWatermark: payload.brandWatermark ?? 'minimal',
    customBrandText: payload.customBrandText?.trim() || undefined
  })

  // 使用函数替换避免 JSON 中出现 $& / $' / $` 等特殊替换模式被 String.replace 误解析
  let html = template.replace(PAYLOAD_PLACEHOLDER, () => safeJson)
  html = html.replace(
    /<title>[\s\S]*?<\/title>/i,
    () => `<title>${escapeHtmlText(titleText)}</title>`
  )

  const tempPath = `${filePath}.tmp`
  try {
    await writeFile(tempPath, html, 'utf8')
    await rename(tempPath, filePath)
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw error
  }
}
