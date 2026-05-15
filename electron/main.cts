// Electron 主进程：创建主窗口、处理窗口控制和开发者工具快捷键
import { app, BrowserWindow, dialog, ipcMain, protocol, type Input, type WebContents } from 'electron'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import {
  acceptDroppedVideo,
  acceptDroppedVideos,
  scanCourseFolder,
  selectCourseFolder,
  selectCourseFolderPath,
  selectVideo,
  type SelectCourseFolderResult,
  type SelectVideoResult,
} from './services/fileService.cjs'
import {
  cancelCompressTask,
  cancelEnhanceTask,
  cancelMergeTask,
  cancelTrimTask,
  checkFfmpeg,
  compressVideo,
  captureVideoFrameToClipboard,
  enhanceVideo,
  mergeVideo,
  trimVideo,
} from './services/ffmpegService.cjs'
import {
  exportVideoNotesMarkdown,
  type ExportVideoNotesMarkdownPayload,
} from './services/exportService.cjs'
import {
  loadVideoNotesEntries,
  loadFfmpegPath,
  loadShortcutValues,
  loadVideoNotesFolders,
  saveFfmpegPath,
  saveVideoNotesEntries,
  saveShortcutValues,
  saveVideoNotesFolders,
  type PersistedVideoNoteEntry,
  type ShortcutValues,
  type VideoNotesBoundCourseFolder,
} from './services/configService.cjs'

let mainWindow: BrowserWindow | null = null
let devToolsShortcutRegistered = false

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app-ui',
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
  {
    scheme: 'app-media',
    privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true },
  },
])

// 判断当前是否处于开发运行环境
function isDevelopment(): boolean {
  return process.env.NODE_ENV === 'development' || !app.isPackaged
}

// 返回桌面窗口使用的应用图标路径
function resolveDesktopIconPath(): string {
  return path.join(app.getAppPath(), 'build', 'icons', 'opalpeg-icon.ico')
}

// 切换主窗口内嵌开发者工具显示状态
function toggleDevTools(): void {
  if (!mainWindow) return

  const { webContents } = mainWindow
  if (webContents.isDevToolsOpened()) {
    webContents.closeDevTools()
  } else {
    webContents.openDevTools({ mode: 'right', activate: true })
  }
}

// 判断输入事件是否为 Shift+F12
function isDevToolsShortcut(input: Input): boolean {
  return input.key === 'F12' && input.shift && input.type === 'keyDown'
}

// 给指定 webContents 注册 Shift+F12，主页面和 DevTools 面板都需要监听
function registerDevToolsShortcut(webContents: WebContents): void {
  webContents.on('before-input-event', (event, input) => {
    if (!isDevToolsShortcut(input)) return

    event.preventDefault()
    toggleDevTools()
  })
}

// DevTools 打开后焦点在 DevTools 内部，因此要给 DevTools 自身也注册关闭快捷键
function registerDevToolsPanelShortcut(): void {
  if (!mainWindow || devToolsShortcutRegistered) return

  const devToolsWebContents = mainWindow.webContents.devToolsWebContents
  if (!devToolsWebContents) return

  registerDevToolsShortcut(devToolsWebContents)
  devToolsShortcutRegistered = true
}

// 创建应用主窗口
function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    frame: false,
    icon: resolveDesktopIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  })

  registerDevToolsShortcut(mainWindow.webContents)
  mainWindow.webContents.on('devtools-opened', registerDevToolsPanelShortcut)
  mainWindow.webContents.on('devtools-closed', () => {
    devToolsShortcutRegistered = false
  })
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[ERROR] window load failed: ${errorCode} ${errorDescription} -> ${validatedURL}`)
  })

  if (isDevelopment()) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    mainWindow.loadURL('app-ui://-/index.html')
  }

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized-changed', true))
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized-changed', false))
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// 根据视频扩展名返回基础媒体类型
function getVideoContentType(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase()
  const contentTypes: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.wmv': 'video/x-ms-wmv',
    '.flv': 'video/x-flv',
  }

  return contentTypes[extension] ?? 'application/octet-stream'
}

// 根据静态资源扩展名返回前端页面所需的基础 MIME 类型
function getUiContentType(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase()
  const contentTypes: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
  }

  return contentTypes[extension] ?? 'application/octet-stream'
}

// 注册前端静态资源协议，避免生产包直接从 file:// 加载 app.asar 内的页面
function registerUiProtocol(): void {
  protocol.handle('app-ui', async (request) => {
    const requestUrl = new URL(request.url)
    const isReservedHost = requestUrl.hostname === '' || requestUrl.hostname === '-' || requestUrl.hostname === 'app'
    const hostPathSegment = isReservedHost ? '' : requestUrl.hostname
    const pathSegment = requestUrl.pathname === '/' ? '' : requestUrl.pathname.replace(/^\/+/, '')
    const relativePath = [hostPathSegment, pathSegment].filter(Boolean).join('/')
    const distRoot = path.join(app.getAppPath(), 'dist')
    const normalizedRequestPath = path.normalize(relativePath || 'index.html').replace(/^\\+/, '').replace(/^\/+/, '')
    const resolvedPath = path.join(distRoot, normalizedRequestPath)
    const relativeResolvedPath = path.relative(distRoot, resolvedPath)

    console.info(`[INFO] app-ui request: url=${request.url} path=${normalizedRequestPath} resolved=${resolvedPath}`)

    if (relativeResolvedPath.startsWith('..') || path.isAbsolute(relativeResolvedPath)) {
      console.error(`[ERROR] app-ui denied path traversal: ${resolvedPath}`)
      return new Response('Invalid UI path', { status: 403 })
    }

    const fileBuffer = await fsp.readFile(resolvedPath).catch(() => null)
    if (!fileBuffer) {
      console.error(`[ERROR] app-ui missing asset: ${resolvedPath}`)
      return new Response('UI asset not found', { status: 404 })
    }

    return new Response(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': getUiContentType(resolvedPath),
      },
    })
  })
}

// 解析 video 元素发来的 Range 请求
function parseRangeHeader(rangeHeader: string | null, fileSize: number): { start: number; end: number } | null {
  if (!rangeHeader) return { start: 0, end: fileSize - 1 }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader)
  if (!match) return null

  const [, startText, endText] = match
  const start = startText ? Number(startText) : 0
  const end = endText ? Number(endText) : fileSize - 1

  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
    return null
  }

  return { start, end: Math.min(end, fileSize - 1) }
}

// 注册播放器专用本地媒体协议，避免渲染进程直接加载 file:// 视频
function registerMediaProtocol(): void {
  protocol.handle('app-media', async (request) => {
    const requestUrl = new URL(request.url)
    if (requestUrl.hostname !== 'video') {
      return new Response('Invalid media host', { status: 400 })
    }

    const encodedPath = requestUrl.pathname.replace(/^\//, '')
    const filePath = Buffer.from(encodedPath, 'base64url').toString('utf8')
    const stats = await fsp.stat(filePath).catch(() => null)
    if (!stats?.isFile()) {
      return new Response('Media not found', { status: 404 })
    }

    const range = parseRangeHeader(request.headers.get('range'), stats.size)
    if (!range) {
      return new Response(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${stats.size}`,
          'Accept-Ranges': 'bytes',
        },
      })
    }

    const chunkSize = range.end - range.start + 1
    const stream = fs.createReadStream(filePath, { start: range.start, end: range.end })
    const body = Readable.toWeb(stream) as unknown as BodyInit
    const hasRangeHeader = Boolean(request.headers.get('range'))

    return new Response(request.method === 'HEAD' ? null : body, {
      status: hasRangeHeader ? 206 : 200,
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Type': getVideoContentType(filePath),
        'Content-Length': String(chunkSize),
        ...(hasRangeHeader ? { 'Content-Range': `bytes ${range.start}-${range.end}/${stats.size}` } : {}),
      },
    })
  })
}

// 输出视频路径日志，方便从终端确认前后端链路
function logSelectedVideo(result: SelectVideoResult): void {
  if (!result.canceled && result.videos?.length) {
    result.videos.forEach((video) => {
      if (video.filePath) console.info(`[INFO] video path: ${video.filePath}`)
    })
  }
}

// 输出课程文件夹路径日志，方便从终端确认文件夹选择链路
function logSelectedCourseFolder(result: SelectCourseFolderResult): void {
  if (!result.canceled && result.folder?.path) {
    console.info(`[INFO] course folder path: ${result.folder.path}`)
  }
}

// 启动时检查 FFmpeg 状态，并把结果输出到终端
async function logFfmpegStatus(): Promise<void> {
  const status = await checkFfmpeg()
  if (status.ready) {
    console.info(`[INFO] ffmpeg READY: ${status.ffmpegPath}`)
    return
  }

  console.warn(`[WARN] ffmpeg NOT READY: ${status.error}`)
}

ipcMain.on('window:minimize', () => mainWindow?.minimize())
ipcMain.on('window:maximize', () => {
  mainWindow?.isMaximized() ? mainWindow.unmaximize() : mainWindow?.maximize()
})
ipcMain.on('window:close', () => mainWindow?.close())

ipcMain.handle('file:selectVideo', async () => {
  const result = await selectVideo(mainWindow)
  logSelectedVideo(result)
  return result
})

ipcMain.handle('file:selectCourseFolder', async () => {
  const result = await selectCourseFolder(mainWindow)
  logSelectedCourseFolder(result)
  return result
})

ipcMain.handle('file:selectCourseFolderPath', () => selectCourseFolderPath(mainWindow))

ipcMain.handle('file:scanCourseFolder', async (_event, folderPath: string) => {
  const result = await scanCourseFolder(folderPath)
  logSelectedCourseFolder(result)
  return result
})

ipcMain.handle('file:acceptDroppedVideo', async (_event, filePath: string) => {
  const result = await acceptDroppedVideo(filePath)
  logSelectedVideo(result)
  return result
})

ipcMain.handle('file:acceptDroppedVideos', async (_event, filePaths: string[]) => {
  const result = await acceptDroppedVideos(filePaths)
  logSelectedVideo(result)
  return result
})

ipcMain.handle('config:loadVideoNotesFolders', loadVideoNotesFolders)
ipcMain.handle('config:saveVideoNotesFolders', (_event, folders: VideoNotesBoundCourseFolder[]) => saveVideoNotesFolders(folders))
ipcMain.handle('config:loadFfmpegPath', loadFfmpegPath)
ipcMain.handle('config:saveFfmpegPath', (_event, ffmpegPath: string) => saveFfmpegPath(ffmpegPath))
ipcMain.handle('config:loadVideoNotesEntries', (_event, payload: { folderId: string; folderPath: string; videoFilePath: string }) => (
  loadVideoNotesEntries(payload.folderId, payload.folderPath, payload.videoFilePath)
))
ipcMain.handle('config:saveVideoNotesEntries', (_event, payload: { folderId: string; folderPath: string; videoFilePath: string; entries: PersistedVideoNoteEntry[] }) => (
  saveVideoNotesEntries(payload.folderId, payload.folderPath, payload.videoFilePath, payload.entries)
))
ipcMain.handle('config:loadShortcutValues', loadShortcutValues)
ipcMain.handle('config:saveShortcutValues', (_event, values: ShortcutValues) => saveShortcutValues(values))
ipcMain.handle('export:videoNotesMarkdown', (_event, payload: ExportVideoNotesMarkdownPayload) => (
  exportVideoNotesMarkdown(mainWindow, payload)
))

ipcMain.handle('ffmpeg:check', checkFfmpeg)
ipcMain.handle('ffmpeg:selectPath', async () => {
  const options: Electron.OpenDialogOptions = {
    title: '选择 FFmpeg 所在目录',
    properties: ['openDirectory'],
  }

  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options)

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true }
  }

  return { canceled: false, directoryPath: result.filePaths[0] }
})
ipcMain.handle('ffmpeg:captureVideoFrameToClipboard', (_event, payload) => captureVideoFrameToClipboard(payload))
ipcMain.handle('ffmpeg:trimVideo', async (event, payload) => trimVideo(payload, (progress) => {
  event.sender.send('ffmpeg:trimProgress', progress)
}))
ipcMain.handle('ffmpeg:cancelTrimTask', cancelTrimTask)
ipcMain.handle('ffmpeg:compressVideo', async (event, payload) => compressVideo(payload, (progress) => {
  event.sender.send('ffmpeg:compressProgress', progress)
}))
ipcMain.handle('ffmpeg:cancelCompressTask', cancelCompressTask)
ipcMain.handle('ffmpeg:enhanceVideo', async (event, payload) => enhanceVideo(payload, (progress) => {
  event.sender.send('ffmpeg:enhanceProgress', progress)
}))
ipcMain.handle('ffmpeg:cancelEnhanceTask', cancelEnhanceTask)
ipcMain.handle('ffmpeg:mergeVideo', async (event, payload) => mergeVideo(payload, (progress) => {
  event.sender.send('ffmpeg:mergeProgress', progress)
}))
ipcMain.handle('ffmpeg:cancelMergeTask', cancelMergeTask)

app.whenReady().then(async () => {
  registerUiProtocol()
  registerMediaProtocol()
  createWindow()
  void logFfmpegStatus().catch(() => undefined)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
