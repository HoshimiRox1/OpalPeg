// 配置服务：持久化用户偏好和视频笔记课程库绑定目录
import { app } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { SelectedVideoItem } from './fileService.cjs'

export type ShortcutId = 'addNote' | 'captureFrame' | 'toggleComplete' | 'focusNoteInput'
export type ShortcutValues = Record<ShortcutId, string>

export interface VideoNotesBoundCourseFolder {
  id: string
  name: string
  path: string
  videoCount: number
  lastOpened: string
  isBound: boolean
  firstVideo?: SelectedVideoItem
  videos?: SelectedVideoItem[]
  accentClass?: string
}

export interface PersistedVideoNoteEntry {
  id: string
  content: string
  timeSeconds: number
  createdAt: number
}

interface AppConfig {
  videoNotes?: {
    boundCourseFolders?: VideoNotesBoundCourseFolder[]
  }
  ffmpeg?: {
    path?: string
  }
  shortcuts?: {
    values?: Partial<ShortcutValues>
  }
}

const CONFIG_FILE_NAME = 'opalpeg-config.json'
const VIDEO_NOTES_DIRECTORY_NAME = 'video-notes'

const defaultShortcutValues: ShortcutValues = {
  addNote: 'Shift + Enter',
  captureFrame: 'Alt + C',
  toggleComplete: 'Alt + Enter',
  focusNoteInput: 'Ctrl + N',
}

// 返回应用配置文件路径
function getConfigPath(): string {
  return path.join(app.getPath('userData'), CONFIG_FILE_NAME)
}

// 返回目录级视频笔记文件所在目录
function getVideoNotesDirectoryPath(): string {
  return path.join(app.getPath('userData'), VIDEO_NOTES_DIRECTORY_NAME)
}

// 返回单个绑定目录对应的视频笔记文件路径
function getVideoNotesFilePath(folderId: string): string {
  return path.join(getVideoNotesDirectoryPath(), `${folderId}.json`)
}

// 读取配置文件，文件不存在时返回空配置
async function readConfig(): Promise<AppConfig> {
  const configPath = getConfigPath()
  const configText = await fs.readFile(configPath, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null
    throw error
  })

  if (!configText) {
    return {}
  }

  try {
    return JSON.parse(configText) as AppConfig
  } catch {
    return {}
  }
}

// 写入配置文件，确保用户配置目录存在
async function writeConfig(config: AppConfig): Promise<void> {
  const configPath = getConfigPath()
  await fs.mkdir(path.dirname(configPath), { recursive: true })
  await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf8')
}

interface FolderVideoNotesFile {
  folderId: string
  folderPath: string
  videos?: Record<string, PersistedVideoNoteEntry[]>
}

// 读取单个绑定目录的视频笔记文件，文件不存在时返回空结构
async function readVideoNotesFile(folderId: string, folderPath: string): Promise<FolderVideoNotesFile> {
  const filePath = getVideoNotesFilePath(folderId)
  const fileText = await fs.readFile(filePath, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null
    throw error
  })

  if (!fileText) {
    return {
      folderId,
      folderPath,
      videos: {},
    }
  }

  try {
    const parsed = JSON.parse(fileText) as FolderVideoNotesFile
    return {
      folderId,
      folderPath,
      videos: parsed.videos ?? {},
    }
  } catch {
    return {
      folderId,
      folderPath,
      videos: {},
    }
  }
}

// 写入单个绑定目录的视频笔记文件
async function writeVideoNotesFile(folderId: string, payload: FolderVideoNotesFile): Promise<void> {
  const filePath = getVideoNotesFilePath(folderId)
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8')
}

// 去掉不完整目录项，避免把异常状态写回配置
function normalizeBoundCourseFolders(folders: VideoNotesBoundCourseFolder[]): VideoNotesBoundCourseFolder[] {
  return folders
    .filter((folder) => folder.id && folder.path && folder.name)
    .map((folder) => ({
      id: folder.id,
      name: folder.name,
      path: folder.path,
      videoCount: Math.max(0, Number(folder.videoCount) || 0),
      lastOpened: folder.lastOpened || '已保存',
      isBound: Boolean(folder.isBound),
      firstVideo: folder.firstVideo,
      videos: folder.videos,
      accentClass: folder.accentClass,
    }))
}

// 只保留已知快捷键项，避免异常配置污染前端状态
function normalizeShortcutValues(values?: Partial<ShortcutValues>): ShortcutValues {
  return {
    addNote: typeof values?.addNote === 'string' && values.addNote ? values.addNote : defaultShortcutValues.addNote,
    captureFrame: typeof values?.captureFrame === 'string' && values.captureFrame ? values.captureFrame : defaultShortcutValues.captureFrame,
    toggleComplete: typeof values?.toggleComplete === 'string' && values.toggleComplete ? values.toggleComplete : defaultShortcutValues.toggleComplete,
    focusNoteInput: typeof values?.focusNoteInput === 'string' && values.focusNoteInput ? values.focusNoteInput : defaultShortcutValues.focusNoteInput,
  }
}

// 规范化单条视频笔记，避免异常结构写入目录级文件
function normalizeVideoNoteEntries(entries?: PersistedVideoNoteEntry[]): PersistedVideoNoteEntry[] {
  return (entries ?? [])
    .filter((entry) => entry && typeof entry.id === 'string' && typeof entry.content === 'string')
    .map((entry) => ({
      id: entry.id,
      content: entry.content,
      timeSeconds: Math.max(0, Number(entry.timeSeconds) || 0),
      createdAt: Math.max(0, Number(entry.createdAt) || 0),
    }))
}

// 读取视频笔记模块已保存的绑定课程目录
export async function loadVideoNotesFolders(): Promise<VideoNotesBoundCourseFolder[]> {
  const config = await readConfig()
  return normalizeBoundCourseFolders(config.videoNotes?.boundCourseFolders ?? [])
}

// 保存视频笔记模块绑定课程目录
export async function saveVideoNotesFolders(folders: VideoNotesBoundCourseFolder[]): Promise<{ success: boolean; error?: string }> {
  try {
    const config = await readConfig()
    await writeConfig({
      ...config,
      videoNotes: {
        ...config.videoNotes,
        boundCourseFolders: normalizeBoundCourseFolders(folders),
      },
    })

    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '保存视频笔记课程目录失败',
    }
  }
}

// 读取已保存的全局快捷键配置
export async function loadShortcutValues(): Promise<ShortcutValues> {
  const config = await readConfig()
  return normalizeShortcutValues(config.shortcuts?.values)
}

// 保存全局快捷键配置
export async function saveShortcutValues(values: ShortcutValues): Promise<{ success: boolean; error?: string }> {
  try {
    const config = await readConfig()
    await writeConfig({
      ...config,
      shortcuts: {
        ...config.shortcuts,
        values: normalizeShortcutValues(values),
      },
    })

    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '保存快捷键配置失败',
    }
  }
}

// 读取已保存的 FFmpeg 路径配置
export async function loadFfmpegPath(): Promise<string> {
  const config = await readConfig()
  return typeof config.ffmpeg?.path === 'string' ? config.ffmpeg.path : ''
}

// 保存 FFmpeg 路径配置
export async function saveFfmpegPath(ffmpegPath: string): Promise<{ success: boolean; error?: string }> {
  try {
    const config = await readConfig()
    await writeConfig({
      ...config,
      ffmpeg: {
        ...config.ffmpeg,
        path: ffmpegPath.trim(),
      },
    })

    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '保存 FFmpeg 路径失败',
    }
  }
}

// 读取单个绑定目录中某个视频文件的笔记列表
export async function loadVideoNotesEntries(folderId: string, folderPath: string, videoFilePath: string): Promise<PersistedVideoNoteEntry[]> {
  if (!folderId || !folderPath || !videoFilePath) {
    return []
  }

  const folderNotesFile = await readVideoNotesFile(folderId, folderPath)
  return normalizeVideoNoteEntries(folderNotesFile.videos?.[videoFilePath])
}

// 保存单个绑定目录中某个视频文件的笔记列表
export async function saveVideoNotesEntries(
  folderId: string,
  folderPath: string,
  videoFilePath: string,
  entries: PersistedVideoNoteEntry[],
): Promise<{ success: boolean; error?: string }> {
  if (!folderId || !folderPath || !videoFilePath) {
    return { success: false, error: '保存视频笔记失败：目录或视频路径缺失' }
  }

  try {
    const folderNotesFile = await readVideoNotesFile(folderId, folderPath)
    const nextVideos = {
      ...(folderNotesFile.videos ?? {}),
      [videoFilePath]: normalizeVideoNoteEntries(entries),
    }

    await writeVideoNotesFile(folderId, {
      folderId,
      folderPath,
      videos: nextVideos,
    })

    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '保存视频笔记失败',
    }
  }
}
