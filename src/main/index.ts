import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { IpcProtocol, WindowStateInfo } from '../shared/ipc-channels'
import { ProjectRepo } from './db/projectRepo'
import { openTemplateDatabase } from './db/sqlite'
import { TemplateRepo } from './db/templateRepo'
import { cancelArchGeneration, generateArchitectureTopology } from './services/aiArchGenerator'
import { exportProjectExcel, exportProjectPdf } from './services/docExporter'
import { getSafeAIConfig, saveAIConfig, testAIConnection } from './services/aiConfigStore'
import { cancelDirectorGeneration, generateDirectorScript } from './services/aiDirector'
import { exportProjectHtml } from './services/htmlBundler'
import { importExcelSheets, previewExcel } from './services/excelImporter'
import { exportProjectPptx } from './services/pptxExporter'
import { readProjectFile, writeProjectFile } from './services/projectPacker'
import { exportRecordedVideo } from './services/videoTranscoder'

// 保留现有 userData 目录确保历史 SQLite 模板库与 AI 密钥配置无缝迁移
app.setPath('userData', join(app.getPath('appData'), 'ArchStudio'))
app.setName('层构 Stratum')

const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) app.quit()

const BRAND_TITLE = '层构 Stratum'
let mainWindow: BrowserWindow | null = null
let isForceClosing = false

function getWindowState(window: BrowserWindow): WindowStateInfo {
  return {
    platform: process.platform,
    isMaximized: window.isMaximized()
  }
}

function pushWindowState(window: BrowserWindow): void {
  if (window.isDestroyed()) return
  window.webContents.send('window:stateChanged', getWindowState(window))
}

function createWindow(): void {
  const isMac = process.platform === 'darwin'
  isForceClosing = false

  const window = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 600,
    title: BRAND_TITLE,
    backgroundColor: '#F8FAFC',
    show: false,
    ...(isMac
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 14, y: 12 }
        }
      : {
          frame: false,
          autoHideMenuBar: true
        }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })

  mainWindow = window
  window.once('ready-to-show', () => window.show())
  window.on('maximize', () => pushWindowState(window))
  window.on('unmaximize', () => pushWindowState(window))
  window.on('enter-full-screen', () => pushWindowState(window))
  window.on('leave-full-screen', () => pushWindowState(window))

  window.on('close', (event) => {
    if (isForceClosing || window.webContents.isDestroyed() || window.webContents.isCrashed()) return
    event.preventDefault()
    window.webContents.send('window:beforeClose')
  })

  window.on('closed', () => {
    isForceClosing = false
    mainWindow = null
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
  const loaded = devUrl
    ? window.loadURL(devUrl)
    : window.loadFile(join(__dirname, '../renderer/index.html'))
  void loaded.catch((error: unknown) => {
    console.error(error)
    dialog.showErrorBox(BRAND_TITLE, '无法打开工作区。')
    isForceClosing = true
    app.quit()
  })
}

function handle<Channel extends keyof IpcProtocol>(
  channel: Channel,
  handler: (
    window: BrowserWindow,
    ...args: IpcProtocol[Channel]['args']
  ) => IpcProtocol[Channel]['result'] | Promise<IpcProtocol[Channel]['result']>
): void {
  ipcMain.handle(channel, (event, ...args: IpcProtocol[Channel]['args']) => {
    if (
      !mainWindow ||
      event.sender !== mainWindow.webContents ||
      event.senderFrame !== mainWindow.webContents.mainFrame
    ) {
      throw new Error('无法从此窗口执行操作')
    }
    return handler(mainWindow, ...args)
  })
}

function registerIpc(templates: TemplateRepo, projects: ProjectRepo): void {
  handle('window:minimize', (window) => {
    window.minimize()
  })
  handle('window:toggleMaximize', (window) => {
    if (window.isMaximized()) {
      window.unmaximize()
    } else {
      window.maximize()
    }
    return window.isMaximized()
  })
  handle('window:setFullScreen', (window, enabled) => {
    window.setFullScreen(enabled)
  })
  handle('window:close', (window) => {
    window.close()
  })
  handle('window:confirmClose', (window) => {
    isForceClosing = true
    if (!window.isDestroyed()) {
      window.close()
    }
  })
  handle('window:getState', (window) => getWindowState(window))

  handle('category:list', () => projects.listCategories())
  handle('category:create', (_window, input) => projects.createCategory(input))
  handle('category:update', (_window, id, patch) => projects.updateCategory(id, patch))
  handle('category:delete', (_window, id) => projects.deleteCategory(id))

  handle('project:listSummaries', () => projects.listSummaries())
  handle('project:getById', (_window, id) => projects.getById(id))
  handle('project:create', (_window, input) => projects.createProject(input))
  handle('project:save', (_window, input) => projects.saveProject(input))
  handle('project:updateMeta', (_window, id, patch) => projects.updateMeta(id, patch))
  handle('project:duplicate', (_window, id) => projects.duplicateProject(id))
  handle('project:delete', (_window, id) => projects.deleteProject(id))
  handle('project:importArchxToLibrary', (_window, filePath, categoryId) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('文件路径无效')
    }
    return projects.importArchxToLibrary(filePath, categoryId)
  })
  handle('project:exportArchx', (_window, source, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('导出路径无效')
    }
    return projects.exportArchx(source, filePath)
  })

  handle('templates:list', () => templates.list())
  handle('templates:save-group', (_window, group) => templates.saveGroup(group))
  handle('templates:delete-group', (_window, id) => templates.deleteGroup(id))
  handle('templates:save-resource', (_window, template) => templates.saveResource(template))
  handle('templates:delete-resource', (_window, id) => templates.deleteResource(id))
  handle('templates:save-edge', (_window, template) => templates.saveEdge(template))
  handle('templates:delete-edge', (_window, id) => templates.deleteEdge(id))

  handle('files:choose', async (window, kind, defaultPath) => {
    const projectFilter = { name: `${BRAND_TITLE} 方案`, extensions: ['archx'] }
    switch (kind) {
      case 'project-save': {
        const result = await dialog.showSaveDialog(window, {
          defaultPath,
          filters: [projectFilter]
        })
        return result.canceled ? null : (result.filePath ?? null)
      }
      case 'export-excel': {
        const result = await dialog.showSaveDialog(window, {
          defaultPath,
          filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }]
        })
        return result.canceled ? null : (result.filePath ?? null)
      }
      case 'export-pdf': {
        const result = await dialog.showSaveDialog(window, {
          defaultPath,
          filters: [{ name: 'PDF 方案书', extensions: ['pdf'] }]
        })
        return result.canceled ? null : (result.filePath ?? null)
      }
      case 'export-html': {
        const result = await dialog.showSaveDialog(window, {
          defaultPath,
          filters: [{ name: '离线交互 HTML 演示包', extensions: ['html'] }]
        })
        return result.canceled ? null : (result.filePath ?? null)
      }
      case 'export-svg': {
        const result = await dialog.showSaveDialog(window, {
          defaultPath,
          filters: [{ name: '矢量图 SVG', extensions: ['svg'] }]
        })
        return result.canceled ? null : (result.filePath ?? null)
      }
      case 'export-pptx': {
        const result = await dialog.showSaveDialog(window, {
          defaultPath,
          filters: [{ name: 'PowerPoint 演示文稿', extensions: ['pptx'] }]
        })
        return result.canceled ? null : (result.filePath ?? null)
      }
      case 'export-mp4': {
        const result = await dialog.showSaveDialog(window, {
          defaultPath,
          filters: [{ name: 'MP4 高清演播视频', extensions: ['mp4'] }]
        })
        return result.canceled ? null : (result.filePath ?? null)
      }
      case 'export-webm': {
        const result = await dialog.showSaveDialog(window, {
          defaultPath,
          filters: [{ name: 'WebM 演示视频', extensions: ['webm'] }]
        })
        return result.canceled ? null : (result.filePath ?? null)
      }
      case 'project-open':
      case 'excel': {
        const filters =
          kind === 'excel'
            ? [{ name: 'Excel / CSV', extensions: ['xlsx', 'csv'] }]
            : [projectFilter]
        const result = await dialog.showOpenDialog(window, { filters, properties: ['openFile'] })
        return result.canceled ? null : (result.filePaths[0] ?? null)
      }
      default:
        throw new Error('不支持此文件类型')
    }
  })

  handle('excel:preview', (_window, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('文件路径无效')
    }
    return previewExcel(filePath)
  })

  handle('excel:import', (_window, filePath, mappings) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('文件路径无效')
    }
    return importExcelSheets(filePath, mappings, templates)
  })

  handle('project:read', (_window, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('文件路径无效')
    }
    return readProjectFile(filePath)
  })

  handle('project:write', (_window, filePath, project) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('文件路径无效')
    }
    return writeProjectFile(filePath, project)
  })

  handle('export:excel', (_window, filePath, project) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('导出路径无效')
    }
    return exportProjectExcel(filePath, project)
  })

  handle('export:pdf', (_window, filePath, payload) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('导出路径无效')
    }
    return exportProjectPdf(filePath, payload)
  })

  handle('export:html', (_window, filePath, payload) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('导出路径无效')
    }
    return exportProjectHtml(filePath, payload)
  })

  handle('export:svg', async (_window, filePath, svgText) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('导出路径无效')
    }
    await writeFile(filePath, svgText, 'utf8')
  })

  handle('export:pptx', (_window, filePath, payload) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('导出路径无效')
    }
    return exportProjectPptx(filePath, payload)
  })

  handle('export:video', (_window, filePath, payload) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('导出路径无效')
    }
    return exportRecordedVideo(filePath, payload)
  })

  handle('ai:getConfig', () => getSafeAIConfig())
  handle('ai:saveConfig', (_window, input) => saveAIConfig(input))
  handle('ai:testConnection', (_window, override) => testAIConnection(override))
  handle('ai:generateScript', (window, req) => generateDirectorScript(window, req))
  handle('ai:generateArchitecture', (window, req) => generateArchitectureTopology(window, req))
  handle('ai:cancelGenerate', (_window, requestId) => {
    const a = cancelDirectorGeneration(requestId)
    const b = cancelArchGeneration(requestId)
    return a || b
  })

  handle('shell:show-in-folder', (_window, filePath) => {
    if (typeof filePath === 'string' && filePath.trim()) {
      shell.showItemInFolder(filePath)
    }
  })

  handle('shell:open-path', (_window, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('文件路径无效')
    }
    return shell.openPath(filePath)
  })
}

void app
  .whenReady()
  .then(() => {
    if (!hasSingleInstanceLock) return
    nativeTheme.themeSource = 'light'
    const db = openTemplateDatabase()
    app.once('will-quit', () => db.close())
    if (process.platform === 'darwin') {
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          { role: 'appMenu' as const },
          { role: 'editMenu' },
          { role: 'windowMenu' }
        ])
      )
    } else {
      Menu.setApplicationMenu(null)
    }
    registerIpc(new TemplateRepo(db), new ProjectRepo(db))
    createWindow()
    app.on('activate', () => {
      if (!mainWindow) createWindow()
    })
  })
  .catch((error: unknown) => {
    console.error(error)
    dialog.showErrorBox(BRAND_TITLE, '无法启动工作区或打开本地模板库。')
    app.quit()
  })

app.on('second-instance', () => {
  if (mainWindow?.isMinimized()) mainWindow.restore()
  mainWindow?.focus()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
