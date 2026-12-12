import type {
  AIProviderConfig,
  ArchLayer,
  ArchProjectFile,
  DirectorStep,
  AssetEntity,
  CanvasAnnotation,
  EdgeTemplate,
  PresentationRenderMode,
  ProjectCategory,
  ProjectSummaryMeta,
  RelationEntity,
  ResourceTemplate,
  TemplateGroup
} from './schema'

export interface TemplateLibrary {
  groups: TemplateGroup[]
  resources: ResourceTemplate[]
  edges: EdgeTemplate[]
}

export type FileDialogKind =
  | 'excel'
  | 'project-open'
  | 'project-save'
  | 'export-excel'
  | 'export-pdf'
  | 'export-html'
  | 'export-svg'
  | 'export-pptx'
  | 'export-mp4'
  | 'export-webm'

export interface CanvasImageCapture {
  canvasId: string
  canvasName: string
  dataUrl: string
}

export interface PdfExportPayload {
  project: ArchProjectFile
  captures: CanvasImageCapture[]
  redactSensitive?: boolean
}

export interface HtmlExportPayload {
  project: ArchProjectFile
  defaultRenderMode: PresentationRenderMode
  title?: string
  includeSubCanvases?: boolean
  defaultToScript?: boolean
  theme?: 'light' | 'dark'
  redactSensitive?: boolean
  executiveMode?: boolean
  brandWatermark?: 'minimal' | 'custom' | 'hidden'
  customBrandText?: string
}

export interface PptxSlideCapture {
  title: string
  subtitle?: string
  notes?: string
  imageDataUrl?: string
  isCover?: boolean
}

export interface PptxExportPayload {
  project: ArchProjectFile
  slides: PptxSlideCapture[]
}

export interface AIArchGenerateRequest {
  requestId: string
  prompt: string
  modelOverride?: string
}

export interface AIArchGenerateResult extends Pick<
  ArchProjectFile,
  'executiveOverview' | 'drills'
> {
  assets: AssetEntity[]
  relations: RelationEntity[]
  annotations: CanvasAnnotation[]
}

export interface VideoExportPayload {
  format: 'mp4' | 'webm'
  data: Uint8Array
}

export type SafeAIProviderConfig = Omit<AIProviderConfig, 'apiKey'> & {
  hasApiKey: boolean
  maskedApiKey: string
  encryptionAvailable: boolean
}

export type AIConfigSaveInput = Omit<AIProviderConfig, 'apiKey'> & {
  apiKey?: string
  clearApiKey?: boolean
}

export interface AITestConnectionResult {
  ok: boolean
  message: string
  latencyMs?: number
}

export type AICameraIntent =
  'overview' | 'focus_asset' | 'trace_bounds' | 'layer_focus' | 'sandbox_hero'

export interface RawDirectorStep extends Pick<
  DirectorStep,
  'drillId' | 'architectureVariant' | 'autoCompareResult'
> {
  title: string
  canvasId: string
  renderMode: PresentationRenderMode
  durationSec: number
  cameraIntent: AICameraIntent
  targetLayer?: ArchLayer
  focusedAssetId?: string
  focusedRelationId?: string
  traceHighlightAssetId?: string
  highlightPropertyKeys?: string[]
  narration: string
}

export interface RawDirectorScript extends Pick<ArchProjectFile, 'executiveOverview' | 'drills'> {
  assetUpdates?: Array<Pick<AssetEntity, 'id' | 'businessRole' | 'resiliencePromise' | 'tier'>>
  relationUpdates?: Array<Pick<RelationEntity, 'id' | 'flowKind' | 'tier'>>
  name: string
  promptSummary: string
  steps: RawDirectorStep[]
}

export interface AIDirectorRequest {
  requestId: string
  project: ArchProjectFile
  userPrompt: string
  modelOverride?: string
}

export interface AIStreamChunkEvent {
  requestId: string
  phase: 'reasoning' | 'content' | 'status'
  delta?: string
  message?: string
}

export interface ExcelSheetPreview {
  name: string
  headers: string[]
  sampleRows: string[][]
  rowCount: number
}

export interface ExcelSheetMapping {
  sheetName: string
  // Zero-based column indexes preserve the source order and duplicate headers.
  nameColumn: number
  layerColumn?: number
  summaryColumn?: number
  defaultLayer?: ArchLayer
  groupName?: string
}

export interface ExcelImportResult {
  groups: TemplateGroup[]
  importedCount: number
}

export interface WindowStateInfo {
  platform: NodeJS.Platform
  isMaximized: boolean
}

export interface CategoryCreateInput {
  name: string
  color?: string
}

export interface CategoryUpdateInput {
  name?: string
  color?: string
  sortOrder?: number
}

export interface ProjectCreateInput {
  name?: string
  description?: string
  categoryId?: string | null
}

export interface ProjectSaveInput {
  project: ArchProjectFile
  categoryId?: string | null
  thumbnailDataUrl?: string | null
}

export interface ProjectMetaPatch {
  name?: string
  description?: string
  isStarred?: boolean
  categoryId?: string | null
}

export interface ProjectCreateResult {
  meta: ProjectSummaryMeta
  project: ArchProjectFile
}

export interface ProjectExportSource {
  projectId?: string
  project?: ArchProjectFile
}

interface Request<Args extends unknown[], Result> {
  args: Args
  result: Result
}

export interface IpcProtocol {
  'templates:list': Request<[], TemplateLibrary>
  'templates:save-group': Request<[group: TemplateGroup], TemplateGroup>
  'templates:delete-group': Request<[id: string], boolean>
  'templates:save-resource': Request<[template: ResourceTemplate], ResourceTemplate>
  'templates:delete-resource': Request<[id: string], boolean>
  'templates:save-edge': Request<[template: EdgeTemplate], EdgeTemplate>
  'templates:delete-edge': Request<[id: string], boolean>
  'files:choose': Request<[kind: FileDialogKind, defaultPath?: string], string | null>
  'excel:preview': Request<[filePath: string], ExcelSheetPreview[]>
  'excel:import': Request<[filePath: string, mappings: ExcelSheetMapping[]], ExcelImportResult>
  'project:read': Request<[filePath: string], ArchProjectFile>
  'project:write': Request<[filePath: string, project: ArchProjectFile], void>
  'export:excel': Request<[filePath: string, project: ArchProjectFile], void>
  'export:pdf': Request<[filePath: string, payload: PdfExportPayload], void>
  'export:html': Request<[filePath: string, payload: HtmlExportPayload], void>
  'export:svg': Request<[filePath: string, svgText: string], void>
  'export:pptx': Request<[filePath: string, payload: PptxExportPayload], void>
  'export:video': Request<[filePath: string, payload: VideoExportPayload], void>
  'ai:getConfig': Request<[], SafeAIProviderConfig>
  'ai:saveConfig': Request<[input: AIConfigSaveInput], SafeAIProviderConfig>
  'ai:testConnection': Request<[override?: AIConfigSaveInput], AITestConnectionResult>
  'ai:generateScript': Request<[req: AIDirectorRequest], RawDirectorScript>
  'ai:generateArchitecture': Request<[req: AIArchGenerateRequest], AIArchGenerateResult>
  'ai:cancelGenerate': Request<[requestId?: string], boolean>
  'shell:show-in-folder': Request<[filePath: string], void>
  'shell:open-path': Request<[filePath: string], string>
  'window:minimize': Request<[], void>
  'window:toggleMaximize': Request<[], boolean>
  'window:setFullScreen': Request<[enabled: boolean], void>
  'window:close': Request<[], void>
  'window:confirmClose': Request<[], void>
  'window:getState': Request<[], WindowStateInfo>
  'category:list': Request<[], ProjectCategory[]>
  'category:create': Request<[input: CategoryCreateInput], ProjectCategory>
  'category:update': Request<[id: string, patch: CategoryUpdateInput], ProjectCategory>
  'category:delete': Request<[id: string], boolean>
  'project:listSummaries': Request<[], ProjectSummaryMeta[]>
  'project:getById': Request<[id: string], ArchProjectFile>
  'project:create': Request<[input?: ProjectCreateInput], ProjectCreateResult>
  'project:save': Request<[input: ProjectSaveInput], ProjectSummaryMeta>
  'project:updateMeta': Request<[id: string, patch: ProjectMetaPatch], ProjectSummaryMeta>
  'project:duplicate': Request<[id: string], ProjectSummaryMeta>
  'project:delete': Request<[id: string], boolean>
  'project:importArchxToLibrary': Request<
    [filePath: string, categoryId?: string | null],
    ProjectSummaryMeta
  >
  'project:exportArchx': Request<[source: ProjectExportSource, filePath: string], void>
}

type Method<Channel extends keyof IpcProtocol> = (
  ...args: IpcProtocol[Channel]['args']
) => Promise<IpcProtocol[Channel]['result']>

export interface ArchAPI {
  templates: {
    list: Method<'templates:list'>
    saveGroup: Method<'templates:save-group'>
    deleteGroup: Method<'templates:delete-group'>
    saveResource: Method<'templates:save-resource'>
    deleteResource: Method<'templates:delete-resource'>
    saveEdge: Method<'templates:save-edge'>
    deleteEdge: Method<'templates:delete-edge'>
  }
  files: {
    choose: Method<'files:choose'>
  }
  excel: {
    preview: Method<'excel:preview'>
    import: Method<'excel:import'>
  }
  project: {
    read: Method<'project:read'>
    write: Method<'project:write'>
    listSummaries: Method<'project:listSummaries'>
    getById: Method<'project:getById'>
    create: Method<'project:create'>
    save: Method<'project:save'>
    updateMeta: Method<'project:updateMeta'>
    duplicate: Method<'project:duplicate'>
    delete: Method<'project:delete'>
    importArchxToLibrary: Method<'project:importArchxToLibrary'>
    exportArchx: Method<'project:exportArchx'>
  }
  categories: {
    list: Method<'category:list'>
    create: Method<'category:create'>
    update: Method<'category:update'>
    delete: Method<'category:delete'>
  }
  window: {
    minimize: Method<'window:minimize'>
    toggleMaximize: Method<'window:toggleMaximize'>
    setFullScreen: Method<'window:setFullScreen'>
    close: Method<'window:close'>
    confirmClose: Method<'window:confirmClose'>
    getState: Method<'window:getState'>
    onStateChanged: (listener: (state: WindowStateInfo) => void) => () => void
    onBeforeClose: (listener: () => void) => () => void
  }
  export: {
    excel: Method<'export:excel'>
    pdf: Method<'export:pdf'>
    html: Method<'export:html'>
    svg: Method<'export:svg'>
    pptx: Method<'export:pptx'>
    video: Method<'export:video'>
  }
  ai: {
    getConfig: Method<'ai:getConfig'>
    saveConfig: Method<'ai:saveConfig'>
    testConnection: Method<'ai:testConnection'>
    generateScript: Method<'ai:generateScript'>
    generateArchitecture: Method<'ai:generateArchitecture'>
    cancelGenerate: Method<'ai:cancelGenerate'>
    onStreamChunk: (listener: (event: AIStreamChunkEvent) => void) => () => void
  }
  shell: {
    showInFolder: Method<'shell:show-in-folder'>
    openPath: Method<'shell:open-path'>
  }
}
