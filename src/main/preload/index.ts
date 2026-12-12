import { contextBridge, ipcRenderer } from 'electron'
import type {
  AIStreamChunkEvent,
  ArchAPI,
  IpcProtocol,
  WindowStateInfo
} from '../../shared/ipc-channels'

function invoke<Channel extends keyof IpcProtocol>(channel: Channel) {
  return (...args: IpcProtocol[Channel]['args']): Promise<IpcProtocol[Channel]['result']> =>
    ipcRenderer.invoke(channel, ...args)
}

const archAPI: ArchAPI = {
  templates: {
    list: invoke('templates:list'),
    saveGroup: invoke('templates:save-group'),
    deleteGroup: invoke('templates:delete-group'),
    saveResource: invoke('templates:save-resource'),
    deleteResource: invoke('templates:delete-resource'),
    saveEdge: invoke('templates:save-edge'),
    deleteEdge: invoke('templates:delete-edge')
  },
  files: {
    choose: invoke('files:choose')
  },
  excel: {
    preview: invoke('excel:preview'),
    import: invoke('excel:import')
  },
  project: {
    read: invoke('project:read'),
    write: invoke('project:write'),
    listSummaries: invoke('project:listSummaries'),
    getById: invoke('project:getById'),
    create: invoke('project:create'),
    save: invoke('project:save'),
    updateMeta: invoke('project:updateMeta'),
    duplicate: invoke('project:duplicate'),
    delete: invoke('project:delete'),
    importArchxToLibrary: invoke('project:importArchxToLibrary'),
    exportArchx: invoke('project:exportArchx')
  },
  categories: {
    list: invoke('category:list'),
    create: invoke('category:create'),
    update: invoke('category:update'),
    delete: invoke('category:delete')
  },
  window: {
    minimize: invoke('window:minimize'),
    toggleMaximize: invoke('window:toggleMaximize'),
    setFullScreen: invoke('window:setFullScreen'),
    close: invoke('window:close'),
    confirmClose: invoke('window:confirmClose'),
    getState: invoke('window:getState'),
    onStateChanged: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, payload: WindowStateInfo): void => {
        listener(payload)
      }
      ipcRenderer.on('window:stateChanged', wrapped)
      return () => ipcRenderer.removeListener('window:stateChanged', wrapped)
    },
    onBeforeClose: (listener) => {
      const wrapped = (): void => {
        listener()
      }
      ipcRenderer.on('window:beforeClose', wrapped)
      return () => ipcRenderer.removeListener('window:beforeClose', wrapped)
    }
  },
  export: {
    excel: invoke('export:excel'),
    pdf: invoke('export:pdf'),
    html: invoke('export:html'),
    svg: invoke('export:svg'),
    pptx: invoke('export:pptx'),
    video: invoke('export:video')
  },
  ai: {
    getConfig: invoke('ai:getConfig'),
    saveConfig: invoke('ai:saveConfig'),
    testConnection: invoke('ai:testConnection'),
    generateScript: invoke('ai:generateScript'),
    generateArchitecture: invoke('ai:generateArchitecture'),
    cancelGenerate: invoke('ai:cancelGenerate'),
    onStreamChunk: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, payload: AIStreamChunkEvent): void => {
        listener(payload)
      }
      ipcRenderer.on('ai:streamChunk', wrapped)
      return () => ipcRenderer.removeListener('ai:streamChunk', wrapped)
    }
  },
  shell: {
    showInFolder: invoke('shell:show-in-folder'),
    openPath: invoke('shell:open-path')
  }
}

contextBridge.exposeInMainWorld('archAPI', archAPI)
