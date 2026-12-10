import { create } from 'zustand'
import type {
  CategoryCreateInput,
  CategoryUpdateInput,
  ProjectCreateInput,
  ProjectCreateResult,
  ProjectMetaPatch
} from '../../../shared/ipc-channels'
import type { ProjectCategory, ProjectSummaryMeta } from '../../../shared/schema'

export type GalleryBuiltInFilter = 'all' | 'recent' | 'starred'
export type GalleryFilter = GalleryBuiltInFilter | string
export type GallerySortBy = 'updatedAt' | 'name'
export type GalleryLayoutMode = 'grid' | 'list'

interface WorkspaceState {
  categories: ProjectCategory[]
  projects: ProjectSummaryMeta[]
  loading: boolean
  initialized: boolean
  error: string | null
  selectedFilter: GalleryFilter
  searchQuery: string
  sortBy: GallerySortBy
  layoutMode: GalleryLayoutMode

  initWorkspace: () => Promise<void>
  refreshSummaries: () => Promise<void>
  upsertSummary: (meta: ProjectSummaryMeta) => void

  setSelectedFilter: (filter: GalleryFilter) => void
  setSearchQuery: (query: string) => void
  setSortBy: (sortBy: GallerySortBy) => void
  setLayoutMode: (layoutMode: GalleryLayoutMode) => void

  createCategory: (input: CategoryCreateInput) => Promise<ProjectCategory>
  updateCategory: (id: string, patch: CategoryUpdateInput) => Promise<ProjectCategory>
  deleteCategory: (id: string) => Promise<void>

  createProject: (input?: ProjectCreateInput) => Promise<ProjectCreateResult>
  updateProjectMeta: (id: string, patch: ProjectMetaPatch) => Promise<ProjectSummaryMeta>
  duplicateProject: (id: string) => Promise<ProjectSummaryMeta>
  deleteProject: (id: string) => Promise<void>
  importArchx: (filePath: string, categoryId?: string | null) => Promise<ProjectSummaryMeta>
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  categories: [],
  projects: [],
  loading: false,
  initialized: false,
  error: null,
  selectedFilter: 'all',
  searchQuery: '',
  sortBy: 'updatedAt',
  layoutMode: 'grid',

  initWorkspace: async () => {
    set({ loading: true, error: null })
    try {
      const [categories, projects] = await Promise.all([
        window.archAPI.categories.list(),
        window.archAPI.project.listSummaries()
      ])
      set({
        categories,
        projects,
        loading: false,
        initialized: true,
        error: null
      })
    } catch (error) {
      set({
        loading: false,
        initialized: true,
        error: error instanceof Error ? error.message : '加载工作区失败'
      })
    }
  },

  refreshSummaries: async () => {
    try {
      const projects = await window.archAPI.project.listSummaries()
      set({ projects })
    } catch {
      // 忽略静默刷新异常，避免打断用户
    }
  },

  upsertSummary: (meta) => {
    set((state) => {
      const exists = state.projects.some((item) => item.id === meta.id)
      const next = exists
        ? state.projects.map((item) => (item.id === meta.id ? meta : item))
        : [meta, ...state.projects]
      return { projects: next }
    })
  },

  setSelectedFilter: (selectedFilter) => set({ selectedFilter }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSortBy: (sortBy) => set({ sortBy }),
  setLayoutMode: (layoutMode) => set({ layoutMode }),

  createCategory: async (input) => {
    const created = await window.archAPI.categories.create(input)
    set((state) => ({ categories: [...state.categories, created] }))
    return created
  },

  updateCategory: async (id, patch) => {
    const updated = await window.archAPI.categories.update(id, patch)
    set((state) => ({
      categories: state.categories.map((cat) => (cat.id === id ? updated : cat))
    }))
    return updated
  },

  deleteCategory: async (id) => {
    await window.archAPI.categories.delete(id)
    set((state) => ({
      categories: state.categories.filter((cat) => cat.id !== id),
      projects: state.projects.map((p) => (p.categoryId === id ? { ...p, categoryId: null } : p)),
      selectedFilter: state.selectedFilter === id ? 'all' : state.selectedFilter
    }))
  },

  createProject: async (input) => {
    const result = await window.archAPI.project.create(input)
    get().upsertSummary(result.meta)
    return result
  },

  updateProjectMeta: async (id, patch) => {
    const updated = await window.archAPI.project.updateMeta(id, patch)
    get().upsertSummary(updated)
    return updated
  },

  duplicateProject: async (id) => {
    const duplicated = await window.archAPI.project.duplicate(id)
    get().upsertSummary(duplicated)
    return duplicated
  },

  deleteProject: async (id) => {
    await window.archAPI.project.delete(id)
    set((state) => ({
      projects: state.projects.filter((item) => item.id !== id)
    }))
  },

  importArchx: async (filePath, categoryId) => {
    const meta = await window.archAPI.project.importArchxToLibrary(filePath, categoryId)
    get().upsertSummary(meta)
    return meta
  }
}))
