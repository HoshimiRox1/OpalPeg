// 文件服务：封装系统文件选择器、文件路径整理和基础媒体信息读取逻辑
import { dialog, type BrowserWindow } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createVideoPreviewSprite, createVideoThumbnail, probeMedia } from './ffmpegService.cjs'

export interface SelectedVideoItem {
  filePath?: string
  fileName?: string
  fileUrl?: string
  playbackUrl?: string
  thumbnailPath?: string
  thumbnailUrl?: string
  thumbnailDataUrl?: string
  thumbnailError?: string
  bitrateKbps?: number
  audioBitrateKbps?: number
  durationSeconds?: number
  mediaProbeError?: string
  previewSpritePath?: string
  previewSpriteDataUrl?: string
  previewSpriteFrameCount?: number
  previewSpriteFrameWidth?: number
  previewSpriteFrameHeight?: number
  previewSpriteError?: string
}

export interface SelectVideoResult extends SelectedVideoItem {
  canceled: boolean
  videos?: SelectedVideoItem[]
  error?: string
}

export interface SelectedCourseFolder {
  id: string
  name: string
  path: string
  videoCount: number
  firstVideo?: SelectedVideoItem
  videos?: SelectedVideoItem[]
}

export interface SelectCourseFolderResult {
  canceled: boolean
  folder?: SelectedCourseFolder
  error?: string
}

export interface SelectCourseFolderPathResult {
  canceled: boolean
  folderPath?: string
  error?: string
}

const VIDEO_EXTENSIONS = ['mp4', 'avi', 'mkv', 'mov', 'webm', 'flv', 'wmv', 'm4v']

// 将本地视频路径转换成渲染进程可加载的应用内媒体地址
function toPlaybackUrl(filePath: string): string {
  return `app-media://video/${Buffer.from(filePath, 'utf8').toString('base64url')}`
}

// 将文件路径整理成前端统一使用的视频条目
async function resolveVideoItem(filePath: string, options: { includePreviewSprite?: boolean } = {}): Promise<SelectedVideoItem | null> {
  const stats = await fs.stat(filePath).catch(() => null)
  if (!stats?.isFile()) {
    return null
  }

  const extension = path.extname(filePath).slice(1).toLowerCase()
  if (!VIDEO_EXTENSIONS.includes(extension)) {
    return null
  }

  const mediaInfo = await probeMedia(filePath)
  const thumbnail = await createVideoThumbnail(filePath)
  const previewSprite = options.includePreviewSprite
    ? await createVideoPreviewSprite(filePath, mediaInfo.durationSeconds)
    : null

  return {
    filePath,
    fileName: path.basename(filePath),
    fileUrl: pathToFileURL(filePath).toString(),
    playbackUrl: toPlaybackUrl(filePath),
    thumbnailPath: thumbnail.thumbnailPath,
    thumbnailUrl: thumbnail.thumbnailPath ? pathToFileURL(thumbnail.thumbnailPath).toString() : undefined,
    thumbnailDataUrl: thumbnail.thumbnailDataUrl,
    thumbnailError: thumbnail.error,
    bitrateKbps: mediaInfo.bitrateKbps,
    audioBitrateKbps: mediaInfo.audioBitrateKbps,
    durationSeconds: mediaInfo.durationSeconds,
    mediaProbeError: mediaInfo.error,
    previewSpritePath: previewSprite?.spritePath,
    previewSpriteDataUrl: previewSprite?.spriteDataUrl,
    previewSpriteFrameCount: previewSprite?.frameCount,
    previewSpriteFrameWidth: previewSprite?.frameWidth,
    previewSpriteFrameHeight: previewSprite?.frameHeight,
    previewSpriteError: previewSprite?.error,
  }
}

// 将多个视频条目打包成兼容单文件字段的返回结构
function buildVideoResult(videos: SelectedVideoItem[], error?: string): SelectVideoResult {
  const latestVideo = videos[videos.length - 1]
  if (!latestVideo) {
    return { canceled: true, error: error ?? '请选择支持的视频文件' }
  }

  return {
    canceled: false,
    ...latestVideo,
    videos,
    error,
  }
}

// 判断文件路径是否为支持的视频格式
function isSupportedVideoPath(filePath: string): boolean {
  const extension = path.extname(filePath).slice(1).toLowerCase()
  return VIDEO_EXTENSIONS.includes(extension)
}

// 为课程目录列表构造轻量视频条目，避免批量生成缩略图拖慢扫描
function createCourseVideoListItem(filePath: string): SelectedVideoItem {
  return {
    filePath,
    fileName: path.basename(filePath),
    fileUrl: pathToFileURL(filePath).toString(),
    playbackUrl: toPlaybackUrl(filePath),
  }
}

// 递归扫描课程文件夹内的视频文件
async function collectVideoPaths(folderPath: string): Promise<string[]> {
  const videoPaths: string[] = []
  const pendingDirectories = [folderPath]

  while (pendingDirectories.length > 0) {
    const currentDirectory = pendingDirectories.shift()
    if (!currentDirectory) continue

    const entries = await fs.readdir(currentDirectory, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      const entryPath = path.join(currentDirectory, entry.name)
      if (entry.isDirectory()) {
        pendingDirectories.push(entryPath)
        continue
      }

      if (entry.isFile() && isSupportedVideoPath(entryPath)) {
        videoPaths.push(entryPath)
      }
    }
  }

  return videoPaths.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
}

// 将课程文件夹整理成渲染进程可用的数据结构
async function resolveCourseFolder(folderPath: string): Promise<SelectedCourseFolder | null> {
  const stats = await fs.stat(folderPath).catch(() => null)
  if (!stats?.isDirectory()) {
    return null
  }

  const videoPaths = await collectVideoPaths(folderPath)
  const firstVideo = videoPaths[0] ? await resolveVideoItem(videoPaths[0], { includePreviewSprite: true }) : null
  const videos = videoPaths.map((videoPath, index) => {
    if (index === 0 && firstVideo) {
      return firstVideo
    }

    return createCourseVideoListItem(videoPath)
  })

  return {
    id: Buffer.from(folderPath, 'utf8').toString('base64url'),
    name: path.basename(folderPath) || folderPath,
    path: folderPath,
    videoCount: videoPaths.length,
    firstVideo: firstVideo ?? undefined,
    videos,
  }
}

// 批量整理文件路径，过滤无效文件并保留最新有效视频
async function resolveVideoPaths(filePaths: string[]): Promise<SelectVideoResult> {
  const videos: SelectedVideoItem[] = []
  for (const filePath of filePaths) {
    const video = await resolveVideoItem(filePath)
    if (video) videos.push(video)
  }

  const error = videos.length < filePaths.length ? '部分文件不是支持的视频格式，已自动跳过' : undefined
  return buildVideoResult(videos, error)
}

// 打开系统文件选择器，返回用户选中的视频路径
export async function selectVideo(parentWindow: BrowserWindow | null): Promise<SelectVideoResult> {
  const options: Electron.OpenDialogOptions = {
    title: '选择视频文件',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'Video Files',
        extensions: VIDEO_EXTENSIONS,
      },
      {
        name: 'All Files',
        extensions: ['*'],
      },
    ],
  }

  const result = parentWindow
    ? await dialog.showOpenDialog(parentWindow, options)
    : await dialog.showOpenDialog(options)

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true }
  }

  return resolveVideoPaths(result.filePaths)
}

// 打开系统文件夹选择器，只返回用户确认的目录路径
export async function selectCourseFolderPath(parentWindow: BrowserWindow | null): Promise<SelectCourseFolderPathResult> {
  const options: Electron.OpenDialogOptions = {
    title: '选择课程文件夹',
    properties: ['openDirectory'],
  }

  const result = parentWindow
    ? await dialog.showOpenDialog(parentWindow, options)
    : await dialog.showOpenDialog(options)

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true }
  }

  return { canceled: false, folderPath: result.filePaths[0] }
}

// 扫描课程目录，返回目录信息及第一个视频预览
export async function scanCourseFolder(folderPath: string): Promise<SelectCourseFolderResult> {
  if (!folderPath) {
    return { canceled: true, error: '未读取到课程文件夹路径' }
  }

  const folder = await resolveCourseFolder(folderPath)
  if (!folder) {
    return { canceled: true, error: '请选择有效的课程文件夹' }
  }

  return { canceled: false, folder }
}

// 打开系统文件夹选择器，返回课程目录及第一个视频预览
export async function selectCourseFolder(parentWindow: BrowserWindow | null): Promise<SelectCourseFolderResult> {
  const selectedPath = await selectCourseFolderPath(parentWindow)
  if (selectedPath.canceled || !selectedPath.folderPath) {
    return { canceled: true, error: selectedPath.error }
  }

  return scanCourseFolder(selectedPath.folderPath)
}

// 接收拖拽进来的文件路径，校验后返回标准视频选择结果
export async function acceptDroppedVideo(filePath: string): Promise<SelectVideoResult> {
  if (!filePath) {
    return { canceled: true, error: '未读取到拖拽文件路径' }
  }

  return resolveVideoPaths([filePath])
}

// 接收批量拖拽进来的文件路径，校验后返回标准视频选择结果
export async function acceptDroppedVideos(filePaths: string[]): Promise<SelectVideoResult> {
  if (filePaths.length === 0) {
    return { canceled: true, error: '未读取到拖拽文件路径' }
  }

  return resolveVideoPaths(filePaths)
}
