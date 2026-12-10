import Database from 'better-sqlite3'
import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { EdgeTemplate } from '../../shared/schema'

const defaultEdges: EdgeTemplate[] = [
  {
    id: 'builtin-network',
    name: '网络通信',
    category: 'network',
    shortLabelPattern: 'TCP',
    defaultProperties: [{ key: '协议', value: 'TCP' }],
    lineStyle: 'solid'
  },
  {
    id: 'builtin-rpc',
    name: '服务调用',
    category: 'rpc_api',
    shortLabelPattern: 'HTTPS :443',
    defaultProperties: [
      { key: '协议', value: 'HTTPS' },
      { key: '端口', value: '443' }
    ],
    lineStyle: 'solid'
  },
  {
    id: 'builtin-data-sync',
    name: '数据同步',
    category: 'data_flow',
    shortLabelPattern: '数据同步',
    defaultProperties: [],
    lineStyle: 'dashed'
  }
]

export function openTemplateDatabase(directory?: string): Database.Database {
  const targetDir = directory ?? app.getPath('userData')
  mkdirSync(targetDir, { recursive: true })
  const db = new Database(join(targetDir, 'templates.sqlite'))

  try {
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    db.transaction(() => {
      const currentVersion = Number(db.pragma('user_version', { simple: true }) ?? 0)

      if (currentVersion < 1) {
        db.exec(`
          CREATE TABLE template_groups (
            id TEXT PRIMARY KEY NOT NULL,
            data TEXT NOT NULL
          );
          CREATE TABLE resource_templates (
            id TEXT PRIMARY KEY NOT NULL,
            group_id TEXT NOT NULL REFERENCES template_groups(id) ON DELETE RESTRICT,
            data TEXT NOT NULL
          );
          CREATE INDEX resource_templates_group_id ON resource_templates(group_id);
          CREATE TABLE edge_templates (
            id TEXT PRIMARY KEY NOT NULL,
            data TEXT NOT NULL
          );
        `)

        const insertEdge = db.prepare('INSERT INTO edge_templates (id, data) VALUES (?, ?)')
        for (const edge of defaultEdges) insertEdge.run(edge.id, JSON.stringify(edge))
      }

      if (currentVersion < 2) {
        db.exec(`
          CREATE TABLE IF NOT EXISTS project_categories (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            color TEXT NOT NULL DEFAULT '#64748B',
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            category_id TEXT REFERENCES project_categories(id) ON DELETE SET NULL,
            name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            is_starred INTEGER NOT NULL DEFAULT 0,
            project_json TEXT NOT NULL,
            thumbnail_data_url TEXT,
            asset_count INTEGER NOT NULL DEFAULT 0,
            canvas_count INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects(updated_at DESC);
          CREATE INDEX IF NOT EXISTS idx_projects_category_id ON projects(category_id);
        `)

        const countRow = db
          .prepare<[], { cnt: number }>('SELECT COUNT(*) AS cnt FROM project_categories')
          .get()
        if ((countRow?.cnt ?? 0) === 0) {
          const now = new Date().toISOString()
          const insertCategory = db.prepare(`
            INSERT INTO project_categories (id, name, color, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
          `)
          insertCategory.run('cat-core-business', '核心业务系统', '#2563EB', 0, now, now)
          insertCategory.run('cat-infra-plan', '基础设施规划', '#0D9488', 1, now, now)
        }
      }

      if (currentVersion < 2) {
        db.pragma('user_version = 2')
      }
    })()
    return db
  } catch (error) {
    db.close()
    throw error
  }
}
