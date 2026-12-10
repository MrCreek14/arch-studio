import type Database from 'better-sqlite3'
import type { ExcelImportResult, TemplateLibrary } from '../../shared/ipc-channels'
import type { EdgeTemplate, ResourceTemplate, TemplateGroup } from '../../shared/schema'

type Table = 'template_groups' | 'resource_templates' | 'edge_templates'

export class TemplateRepo {
  constructor(private readonly db: Database.Database) {}

  list(): TemplateLibrary {
    return {
      groups: this.readAll<TemplateGroup>('template_groups'),
      resources: this.readAll<ResourceTemplate>('resource_templates'),
      edges: this.readAll<EdgeTemplate>('edge_templates')
    }
  }

  saveGroup(group: TemplateGroup): TemplateGroup {
    this.db
      .prepare(
        `
      INSERT INTO template_groups (id, data) VALUES (?, ?)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data
    `
      )
      .run(group.id, JSON.stringify(group))
    return group
  }

  saveResource(template: ResourceTemplate): ResourceTemplate {
    if (template.defaultVisibleKeys.length > 3) {
      throw new Error('模板最多可外显 3 个字段')
    }
    this.db
      .prepare(
        `
      INSERT INTO resource_templates (id, group_id, data) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET group_id = excluded.group_id, data = excluded.data
    `
      )
      .run(template.id, template.groupId, JSON.stringify(template))
    return template
  }

  saveImportBatch(
    batches: Array<{ group: TemplateGroup; resources: ResourceTemplate[] }>
  ): ExcelImportResult {
    const upsertGroup = this.db.prepare(`
      INSERT INTO template_groups (id, data) VALUES (?, ?)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data
    `)
    const upsertResource = this.db.prepare(`
      INSERT INTO resource_templates (id, group_id, data) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET group_id = excluded.group_id, data = excluded.data
    `)

    return this.db.transaction(() => {
      const groups: TemplateGroup[] = []
      let importedCount = 0

      for (const batch of batches) {
        upsertGroup.run(batch.group.id, JSON.stringify(batch.group))
        groups.push(batch.group)
        for (const resource of batch.resources) {
          if (resource.defaultVisibleKeys.length > 3) {
            throw new Error('模板最多可外显 3 个字段')
          }
          upsertResource.run(resource.id, resource.groupId, JSON.stringify(resource))
          importedCount += 1
        }
      }

      return { groups, importedCount }
    })()
  }

  saveEdge(template: EdgeTemplate): EdgeTemplate {
    this.db
      .prepare(
        `
      INSERT INTO edge_templates (id, data) VALUES (?, ?)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data
    `
      )
      .run(template.id, JSON.stringify(template))
    return template
  }

  deleteGroup(id: string): boolean {
    const hasResources = this.db
      .prepare('SELECT 1 FROM resource_templates WHERE group_id = ?')
      .get(id)
    if (hasResources) throw new Error('请先移除或迁移分组内的模板')
    return this.remove('template_groups', id)
  }

  deleteResource(id: string): boolean {
    return this.remove('resource_templates', id)
  }

  deleteEdge(id: string): boolean {
    return this.remove('edge_templates', id)
  }

  private readAll<T>(table: Table): T[] {
    const rows = this.db
      .prepare<[], { data: string }>(`SELECT data FROM ${table} ORDER BY rowid`)
      .all()
    return rows.map(({ data }) => JSON.parse(data) as T)
  }

  private remove(table: Table, id: string): boolean {
    return this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id).changes > 0
  }
}
