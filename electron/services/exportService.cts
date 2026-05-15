// 导出服务：负责把视频笔记整理为 Markdown 文本并写出到用户选择的位置
import { dialog, type BrowserWindow } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export interface VideoNoteMarkdownEntry {
  id: string
  content: string
  timeSeconds: number
  createdAt: number
}

export interface ExportVideoNotesMarkdownPayload {
  videoFilePath: string
  videoFileName?: string
  entries: VideoNoteMarkdownEntry[]
}

export interface ExportVideoNotesMarkdownResult {
  success: boolean
  canceled?: boolean
  outputPath?: string
  error?: string
}

// 把秒数格式化为 Markdown 中使用的 [mm:ss] / [hh:mm:ss] 时间标签
function formatTimestampLabel(timeSeconds: number): string {
  const safeSeconds = Math.max(Math.floor(timeSeconds), 0)
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const seconds = safeSeconds % 60
  const paddedMinutes = hours > 0 ? `${minutes}`.padStart(2, '0') : `${minutes}`.padStart(2, '0')
  const paddedSeconds = `${seconds}`.padStart(2, '0')

  if (hours > 0) {
    return `${hours}:${paddedMinutes}:${paddedSeconds}`
  }

  return `${paddedMinutes}:${paddedSeconds}`
}

// 组装单视频笔记导出的 Markdown 文本
function buildVideoNotesMarkdown(payload: ExportVideoNotesMarkdownPayload): string {
  const sortedEntries = [...payload.entries].sort((firstEntry, secondEntry) => {
    if (firstEntry.timeSeconds !== secondEntry.timeSeconds) {
      return firstEntry.timeSeconds - secondEntry.timeSeconds
    }

    return firstEntry.createdAt - secondEntry.createdAt
  })

  const videoLabel = payload.videoFileName || path.basename(payload.videoFilePath) || payload.videoFilePath
  const lines: string[] = [`[${videoLabel}](${pathToFileURL(payload.videoFilePath).toString()})`]

  for (const entry of sortedEntries) {
    lines.push('', `[${formatTimestampLabel(entry.timeSeconds)}]`, entry.content.trim())
  }

  return `${lines.join('\n').trim()}\n`
}

// 导出当前视频的 Markdown 笔记文件
export async function exportVideoNotesMarkdown(
  parentWindow: BrowserWindow | null,
  payload: ExportVideoNotesMarkdownPayload,
): Promise<ExportVideoNotesMarkdownResult> {
  if (!payload.videoFilePath) {
    return { success: false, error: '导出失败：当前视频路径缺失' }
  }

  const defaultBaseName = path.basename(payload.videoFilePath, path.extname(payload.videoFilePath)) || 'video-notes'
  const saveOptions: Electron.SaveDialogOptions = {
    title: '导出 Markdown 笔记',
    defaultPath: `${defaultBaseName}-notes.md`,
    filters: [
      { name: 'Markdown', extensions: ['md'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  }

  const saveResult = parentWindow
    ? await dialog.showSaveDialog(parentWindow, saveOptions)
    : await dialog.showSaveDialog(saveOptions)

  if (saveResult.canceled || !saveResult.filePath) {
    return { success: false, canceled: true }
  }

  try {
    const markdownContent = buildVideoNotesMarkdown(payload)
    await fs.writeFile(saveResult.filePath, markdownContent, 'utf8')
    return {
      success: true,
      outputPath: saveResult.filePath,
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '导出 Markdown 失败',
    }
  }
}
