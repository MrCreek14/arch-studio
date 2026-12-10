import type Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import type {
  CategoryCreateInput,
  CategoryUpdateInput,
  ProjectCreateInput,
  ProjectCreateResult,
  ProjectExportSource,
  ProjectMetaPatch,
  ProjectSaveInput
} from '../../shared/ipc-channels'
import {
  CURRENT_SCHEMA_VERSION,
  type ArchProjectFile,
  type CanvasView,
  type ProjectCategory,
  type ProjectSummaryMeta
} from '../../shared/schema'
import { readProjectFile, validateProjectFile, writeProjectFile } from '../services/projectPacker'

const CATEGORY_COLOR_PALETTE = [
  '#2563EB',
  '#0D9488',
  '#D97706',
  '#475569',
  '#0284C7',
  '#7C3AED'
] as const

interface CategoryRow {
  id: string
  name: string
  color: string
  sort_order: number
  created_at: string
  updated_at: string
}

interface ProjectSummaryRow {
  id: string
  category_id: string | null
  name: string
  description: string
  is_starred: number
  thumbnail_data_url: string | null
  asset_count: number
  canvas_count: number
  created_at: string
  updated_at: string
}

interface ProjectFullRow extends ProjectSummaryRow {
  project_json: string
}

function mapCategoryRow(row: CategoryRow): ProjectCategory {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapSummaryRow(row: ProjectSummaryRow): ProjectSummaryMeta {
  return {
    id: row.id,
    categoryId: row.category_id ?? null,
    name: row.name,
    description: row.description ?? '',
    isStarred: Boolean(row.is_starred),
    thumbnailDataUrl: row.thumbnail_data_url ?? null,
    assetCount: row.asset_count,
    canvasCount: row.canvas_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function createBlankProjectFile(name: string, description: string): ArchProjectFile {
  const now = new Date().toISOString()
  const rootCanvasId = randomUUID()
  const rootCanvas: CanvasView = {
    id: rootCanvasId,
    name: '主画布',
    nodes: [],
    edges: []
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    projectId: randomUUID(),
    name,
    description: description || undefined,
    rootCanvasId,
    assets: {},
    relations: {},
    canvases: { [rootCanvasId]: rootCanvas },
    bookmarks: [],
    scripts: [],
    createdAt: now,
    updatedAt: now
  }
}

export class ProjectRepo {
  constructor(private readonly db: Database.Database) {}

  listCategories(): ProjectCategory[] {
    const rows = this.db
      .prepare<[], CategoryRow>(
        'SELECT id, name, color, sort_order, created_at, updated_at FROM project_categories ORDER BY sort_order ASC, created_at ASC'
      )
      .all()
    return rows.map(mapCategoryRow)
  }

  createCategory(input: CategoryCreateInput): ProjectCategory {
    const name = input.name.trim()
    if (!name) {
      throw new Error('分类名称不能为空')
    }

    const now = new Date().toISOString()
    const stats = this.db
      .prepare<[], { max_order: number | null; cnt: number }>(
        'SELECT MAX(sort_order) AS max_order, COUNT(*) AS cnt FROM project_categories'
      )
      .get()

    const nextOrder = (stats?.max_order ?? -1) + 1
    const count = stats?.cnt ?? 0
    const color =
      input.color?.trim() || CATEGORY_COLOR_PALETTE[count % CATEGORY_COLOR_PALETTE.length]
    const id = randomUUID()

    this.db
      .prepare(
        `
        INSERT INTO project_categories (id, name, color, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      )
      .run(id, name, color, nextOrder, now, now)

    return {
      id,
      name,
      color,
      sortOrder: nextOrder,
      createdAt: now,
      updatedAt: now
    }
  }

  updateCategory(id: string, patch: CategoryUpdateInput): ProjectCategory {
    const existing = this.db
      .prepare<[string], CategoryRow>(
        'SELECT id, name, color, sort_order, created_at, updated_at FROM project_categories WHERE id = ?'
      )
      .get(id)

    if (!existing) {
      throw new Error('目标分类不存在')
    }

    const nextName = patch.name !== undefined ? patch.name.trim() : existing.name
    if (!nextName) {
      throw new Error('分类名称不能为空')
    }

    const nextColor = patch.color?.trim() || existing.color
    const nextOrder = typeof patch.sortOrder === 'number' ? patch.sortOrder : existing.sort_order
    const now = new Date().toISOString()

    this.db
      .prepare(
        `
        UPDATE project_categories
        SET name = ?, color = ?, sort_order = ?, updated_at = ?
        WHERE id = ?
      `
      )
      .run(nextName, nextColor, nextOrder, now, id)

    return {
      id,
      name: nextName,
      color: nextColor,
      sortOrder: nextOrder,
      createdAt: existing.created_at,
      updatedAt: now
    }
  }

  deleteCategory(id: string): boolean {
    return this.db.prepare('DELETE FROM project_categories WHERE id = ?').run(id).changes > 0
  }

  listSummaries(): ProjectSummaryMeta[] {
    const rows = this.db
      .prepare<[], ProjectSummaryRow>(
        `
        SELECT
          id,
          category_id,
          name,
          description,
          is_starred,
          thumbnail_data_url,
          asset_count,
          canvas_count,
          created_at,
          updated_at
        FROM projects
        ORDER BY is_starred DESC, updated_at DESC
      `
      )
      .all()

    return rows.map(mapSummaryRow)
  }

  getById(id: string): ArchProjectFile {
    const row = this.db
      .prepare<[string], { project_json: string }>('SELECT project_json FROM projects WHERE id = ?')
      .get(id)
    if (!row) {
      throw new Error('未找到该架构方案')
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(row.project_json)
    } catch (error) {
      throw new Error('方案数据解析失败', { cause: error })
    }
    return validateProjectFile(parsed)
  }

  createProject(input?: ProjectCreateInput): ProjectCreateResult {
    const name = input?.name?.trim() || '未命名架构方案'
    const description = input?.description?.trim() ?? ''
    const resolvedCategoryId = this.resolveCategoryId(input?.categoryId)
    const project = createBlankProjectFile(name, description)

    const meta = this.saveProject({
      project,
      categoryId: resolvedCategoryId,
      thumbnailDataUrl: null
    })

    return { meta, project }
  }

  saveProject(input: ProjectSaveInput): ProjectSummaryMeta {
    const validated = validateProjectFile(input.project)
    const now = new Date().toISOString()
    const normalized: ArchProjectFile = {
      ...validated,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: now
    }

    const assetCount = Object.keys(normalized.assets).length
    const canvasCount = Object.keys(normalized.canvases).length
    const description = normalized.description?.trim() ?? ''
    const jsonText = JSON.stringify(normalized)

    const existing = this.db
      .prepare<[string], ProjectSummaryRow>(
        `
        SELECT
          id,
          category_id,
          name,
          description,
          is_starred,
          thumbnail_data_url,
          asset_count,
          canvas_count,
          created_at,
          updated_at
        FROM projects
        WHERE id = ?
      `
      )
      .get(normalized.projectId)

    if (existing) {
      const nextCategoryId =
        input.categoryId !== undefined
          ? this.resolveCategoryId(input.categoryId)
          : existing.category_id
      const nextThumb =
        input.thumbnailDataUrl !== undefined ? input.thumbnailDataUrl : existing.thumbnail_data_url

      this.db
        .prepare(
          `
          UPDATE projects
          SET
            category_id = ?,
            name = ?,
            description = ?,
            project_json = ?,
            thumbnail_data_url = ?,
            asset_count = ?,
            canvas_count = ?,
            updated_at = ?
          WHERE id = ?
        `
        )
        .run(
          nextCategoryId,
          normalized.name,
          description,
          jsonText,
          nextThumb,
          assetCount,
          canvasCount,
          now,
          normalized.projectId
        )

      return {
        id: normalized.projectId,
        categoryId: nextCategoryId,
        name: normalized.name,
        description,
        isStarred: Boolean(existing.is_starred),
        thumbnailDataUrl: nextThumb,
        assetCount,
        canvasCount,
        createdAt: existing.created_at,
        updatedAt: now
      }
    }

    const resolvedCategoryId = this.resolveCategoryId(input.categoryId)
    const thumb = input.thumbnailDataUrl ?? null
    const createdAt = normalized.createdAt || now

    this.db
      .prepare(
        `
        INSERT INTO projects (
          id,
          category_id,
          name,
          description,
          is_starred,
          project_json,
          thumbnail_data_url,
          asset_count,
          canvas_count,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        normalized.projectId,
        resolvedCategoryId,
        normalized.name,
        description,
        jsonText,
        thumb,
        assetCount,
        canvasCount,
        createdAt,
        now
      )

    return {
      id: normalized.projectId,
      categoryId: resolvedCategoryId,
      name: normalized.name,
      description,
      isStarred: false,
      thumbnailDataUrl: thumb,
      assetCount,
      canvasCount,
      createdAt,
      updatedAt: now
    }
  }

  updateMeta(id: string, patch: ProjectMetaPatch): ProjectSummaryMeta {
    return this.db.transaction(() => {
      const existing = this.db
        .prepare<[string], ProjectFullRow>(
          `
          SELECT
            id,
            category_id,
            name,
            description,
            is_starred,
            project_json,
            thumbnail_data_url,
            asset_count,
            canvas_count,
            created_at,
            updated_at
          FROM projects
          WHERE id = ?
        `
        )
        .get(id)

      if (!existing) {
        throw new Error('目标方案不存在')
      }

      const nextName = patch.name !== undefined ? patch.name.trim() : existing.name
      if (!nextName) {
        throw new Error('方案名称不能为空')
      }
      const nextDescription =
        patch.description !== undefined ? patch.description.trim() : existing.description
      const nextStarred =
        patch.isStarred !== undefined ? (patch.isStarred ? 1 : 0) : existing.is_starred
      const nextCategoryId =
        patch.categoryId !== undefined
          ? this.resolveCategoryId(patch.categoryId)
          : existing.category_id

      const shouldSyncJson = patch.name !== undefined || patch.description !== undefined
      const nextUpdatedAt = shouldSyncJson ? new Date().toISOString() : existing.updated_at

      let nextJson = existing.project_json
      if (shouldSyncJson) {
        const parsed = validateProjectFile(JSON.parse(existing.project_json))
        const updatedProject: ArchProjectFile = {
          ...parsed,
          name: nextName,
          description: nextDescription || undefined,
          updatedAt: nextUpdatedAt
        }
        nextJson = JSON.stringify(updatedProject)
      }

      this.db
        .prepare(
          `
          UPDATE projects
          SET
            category_id = ?,
            name = ?,
            description = ?,
            is_starred = ?,
            project_json = ?,
            updated_at = ?
          WHERE id = ?
        `
        )
        .run(nextCategoryId, nextName, nextDescription, nextStarred, nextJson, nextUpdatedAt, id)

      return {
        id,
        categoryId: nextCategoryId,
        name: nextName,
        description: nextDescription,
        isStarred: Boolean(nextStarred),
        thumbnailDataUrl: existing.thumbnail_data_url,
        assetCount: existing.asset_count,
        canvasCount: existing.canvas_count,
        createdAt: existing.created_at,
        updatedAt: nextUpdatedAt
      }
    })()
  }

  duplicateProject(id: string): ProjectSummaryMeta {
    const existing = this.db
      .prepare<[string], ProjectFullRow>(
        `
        SELECT
          id,
          category_id,
          name,
          description,
          is_starred,
          project_json,
          thumbnail_data_url,
          asset_count,
          canvas_count,
          created_at,
          updated_at
        FROM projects
        WHERE id = ?
      `
      )
      .get(id)

    if (!existing) {
      throw new Error('目标方案不存在')
    }

    const parsed = validateProjectFile(JSON.parse(existing.project_json))
    const now = new Date().toISOString()
    const cloned: ArchProjectFile = {
      ...parsed,
      projectId: randomUUID(),
      name: `${parsed.name} (副本)`,
      createdAt: now,
      updatedAt: now
    }

    return this.saveProject({
      project: cloned,
      categoryId: existing.category_id,
      thumbnailDataUrl: existing.thumbnail_data_url
    })
  }

  deleteProject(id: string): boolean {
    return this.db.prepare('DELETE FROM projects WHERE id = ?').run(id).changes > 0
  }

  async importArchxToLibrary(
    filePath: string,
    categoryId?: string | null
  ): Promise<ProjectSummaryMeta> {
    const loaded = await readProjectFile(filePath)
    const conflict = this.db
      .prepare<[string], { id: string }>('SELECT id FROM projects WHERE id = ?')
      .get(loaded.projectId)

    const projectToStore: ArchProjectFile = conflict
      ? { ...loaded, projectId: randomUUID() }
      : loaded

    return this.saveProject({
      project: projectToStore,
      categoryId: categoryId ?? null,
      thumbnailDataUrl: null
    })
  }

  async exportArchx(source: ProjectExportSource, filePath: string): Promise<void> {
    let targetProject: ArchProjectFile | null = source.project ?? null
    if (!targetProject && source.projectId) {
      targetProject = this.getById(source.projectId)
    }
    if (!targetProject) {
      throw new Error('未找到可导出的方案内容')
    }
    await writeProjectFile(filePath, targetProject)
  }

  private resolveCategoryId(categoryId?: string | null): string | null {
    if (!categoryId) return null
    const row = this.db
      .prepare<[string], { id: string }>('SELECT id FROM project_categories WHERE id = ?')
      .get(categoryId)
    return row ? row.id : null
  }
}
