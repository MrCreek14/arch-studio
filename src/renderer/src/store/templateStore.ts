import { nanoid } from 'nanoid'
import { create } from 'zustand'
import type { ExcelImportResult, ExcelSheetMapping } from '../../../shared/ipc-channels'
import type { EdgeTemplate, ResourceTemplate, TemplateGroup } from '../../../shared/schema'

interface TemplateState {
  groups: TemplateGroup[]
  resources: ResourceTemplate[]
  edges: EdgeTemplate[]
  loading: boolean
  error: string | null

  load: () => Promise<void>
  saveGroup: (group: TemplateGroup) => Promise<TemplateGroup>
  deleteGroup: (id: string) => Promise<boolean>
  saveResource: (template: ResourceTemplate) => Promise<ResourceTemplate>
  deleteResource: (id: string) => Promise<boolean>
  saveEdge: (template: EdgeTemplate) => Promise<EdgeTemplate>
  deleteEdge: (id: string) => Promise<boolean>
  ensureDefaultGroup: () => Promise<string>
  importExcel: (filePath: string, mappings: ExcelSheetMapping[]) => Promise<ExcelImportResult>
}

export const useTemplateStore = create<TemplateState>((set, get) => ({
  groups: [],
  resources: [],
  edges: [],
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null })
    try {
      const library = await window.archAPI.templates.list()
      set({
        groups: library.groups,
        resources: library.resources,
        edges: library.edges,
        loading: false,
        error: null
      })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '无法加载模板库'
      })
    }
  },

  saveGroup: async (group) => {
    const saved = await window.archAPI.templates.saveGroup(group)
    set((state) => {
      const exists = state.groups.some((item) => item.id === saved.id)
      return {
        groups: exists
          ? state.groups.map((item) => (item.id === saved.id ? saved : item))
          : [...state.groups, saved]
      }
    })
    return saved
  },

  deleteGroup: async (id) => {
    const removed = await window.archAPI.templates.deleteGroup(id)
    if (removed) {
      set((state) => ({
        groups: state.groups.filter((item) => item.id !== id)
      }))
    }
    return removed
  },

  saveResource: async (template) => {
    const normalized: ResourceTemplate = {
      ...template,
      defaultProperties: template.defaultProperties.map((item) => ({ ...item })),
      defaultVisibleKeys: template.defaultVisibleKeys.slice(0, 3)
    }
    const saved = await window.archAPI.templates.saveResource(normalized)
    set((state) => {
      const exists = state.resources.some((item) => item.id === saved.id)
      return {
        resources: exists
          ? state.resources.map((item) => (item.id === saved.id ? saved : item))
          : [...state.resources, saved]
      }
    })
    return saved
  },

  deleteResource: async (id) => {
    const removed = await window.archAPI.templates.deleteResource(id)
    if (removed) {
      set((state) => ({
        resources: state.resources.filter((item) => item.id !== id)
      }))
    }
    return removed
  },

  saveEdge: async (template) => {
    const normalized: EdgeTemplate = {
      ...template,
      defaultProperties: template.defaultProperties.map((item) => ({ ...item }))
    }
    const saved = await window.archAPI.templates.saveEdge(normalized)
    set((state) => {
      const exists = state.edges.some((item) => item.id === saved.id)
      return {
        edges: exists
          ? state.edges.map((item) => (item.id === saved.id ? saved : item))
          : [...state.edges, saved]
      }
    })
    return saved
  },

  deleteEdge: async (id) => {
    const removed = await window.archAPI.templates.deleteEdge(id)
    if (removed) {
      set((state) => ({
        edges: state.edges.filter((item) => item.id !== id)
      }))
    }
    return removed
  },

  ensureDefaultGroup: async () => {
    const existing = get().groups.find((group) => group.name === '自定义模板')
    if (existing) return existing.id
    const now = new Date().toISOString()
    const created: TemplateGroup = {
      id: nanoid(),
      name: '自定义模板',
      createdAt: now,
      updatedAt: now
    }
    await get().saveGroup(created)
    return created.id
  },

  importExcel: async (filePath, mappings) => {
    const result = await window.archAPI.excel.import(filePath, mappings)
    await get().load()
    return result
  }
}))
