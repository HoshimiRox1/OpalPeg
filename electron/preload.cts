// Electron 预加载脚本：向渲染进程暴露安全的窗口控制 API
import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'

type MaximizedChangeCallback = (isMaximized: boolean) => void
type TrimProgressCallback = (progress: { percent: number }) => void
type CompressProgressCallback = (progress: { percent: number }) => void
type EnhanceProgressCallback = (progress: { percent: number }) => void
type MergeProgressCallback = (progress: { percent: number }) => void

contextBridge.exposeInMainWorld('electronAPI', {
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  checkFfmpeg: () => ipcRenderer.invoke('ffmpeg:check'),
  captureVideoFrameToClipboard: (payload: { inputPath: string; timeSeconds: number }) => ipcRenderer.invoke('ffmpeg:captureVideoFrameToClipboard', payload),
  trimVideo: (payload: { inputPath: string; startTime: number; endTime: number; mode?: 'fast' | 'accurate' }) => ipcRenderer.invoke('ffmpeg:trimVideo', payload),
  cancelTrimTask: () => ipcRenderer.invoke('ffmpeg:cancelTrimTask'),
  onTrimProgress: (callback: TrimProgressCallback) => {
    const listener = (_event: IpcRendererEvent, progress: { percent: number }) => callback(progress)
    ipcRenderer.on('ffmpeg:trimProgress', listener)
    return () => ipcRenderer.removeListener('ffmpeg:trimProgress', listener)
  },
  compressVideo: (payload: {
    inputPath: string
    targetBitrateKbps: number
    targetAudioBitrateKbps?: number
    sourceBitrateKbps?: number
    sourceAudioBitrateKbps?: number
  }) => ipcRenderer.invoke('ffmpeg:compressVideo', payload),
  cancelCompressTask: () => ipcRenderer.invoke('ffmpeg:cancelCompressTask'),
  onCompressProgress: (callback: CompressProgressCallback) => {
    const listener = (_event: IpcRendererEvent, progress: { percent: number }) => callback(progress)
    ipcRenderer.on('ffmpeg:compressProgress', listener)
    return () => ipcRenderer.removeListener('ffmpeg:compressProgress', listener)
  },
  enhanceVideo: (payload: {
    inputPath: string
    denoisePreset: 'off' | 'light' | 'medium' | 'strong'
    sharpenPreset: 'off' | 'light' | 'medium' | 'strong'
    scalePreset: 'source-lanczos' | 'source-spline36' | '720p-lanczos' | '1080p-lanczos'
    encoderPreset: 'h264-fast' | 'h264-balanced' | 'h265-quality'
  }) => ipcRenderer.invoke('ffmpeg:enhanceVideo', payload),
  cancelEnhanceTask: () => ipcRenderer.invoke('ffmpeg:cancelEnhanceTask'),
  onEnhanceProgress: (callback: EnhanceProgressCallback) => {
    const listener = (_event: IpcRendererEvent, progress: { percent: number }) => callback(progress)
    ipcRenderer.on('ffmpeg:enhanceProgress', listener)
    return () => ipcRenderer.removeListener('ffmpeg:enhanceProgress', listener)
  },
  mergeVideo: (payload: {
    inputPaths: string[]
    mode?: 'copy' | 'reencode'
    totalDurationSeconds?: number
    targetFps?: number
  }) => ipcRenderer.invoke('ffmpeg:mergeVideo', payload),
  cancelMergeTask: () => ipcRenderer.invoke('ffmpeg:cancelMergeTask'),
  onMergeProgress: (callback: MergeProgressCallback) => {
    const listener = (_event: IpcRendererEvent, progress: { percent: number }) => callback(progress)
    ipcRenderer.on('ffmpeg:mergeProgress', listener)
    return () => ipcRenderer.removeListener('ffmpeg:mergeProgress', listener)
  },
  selectVideo: () => ipcRenderer.invoke('file:selectVideo'),
  selectCourseFolder: () => ipcRenderer.invoke('file:selectCourseFolder'),
  selectCourseFolderPath: () => ipcRenderer.invoke('file:selectCourseFolderPath'),
  scanCourseFolder: (folderPath: string) => ipcRenderer.invoke('file:scanCourseFolder', folderPath),
  loadVideoNotesFolders: () => ipcRenderer.invoke('config:loadVideoNotesFolders'),
  saveVideoNotesFolders: (folders: unknown[]) => ipcRenderer.invoke('config:saveVideoNotesFolders', folders),
  loadFfmpegPath: () => ipcRenderer.invoke('config:loadFfmpegPath'),
  saveFfmpegPath: (ffmpegPath: string) => ipcRenderer.invoke('config:saveFfmpegPath', ffmpegPath),
  loadVideoNotesEntries: (payload: { folderId: string; folderPath: string; videoFilePath: string }) => ipcRenderer.invoke('config:loadVideoNotesEntries', payload),
  saveVideoNotesEntries: (payload: { folderId: string; folderPath: string; videoFilePath: string; entries: unknown[] }) => ipcRenderer.invoke('config:saveVideoNotesEntries', payload),
  exportVideoNotesMarkdown: (payload: { videoFilePath: string; videoFileName?: string; entries: unknown[] }) => ipcRenderer.invoke('export:videoNotesMarkdown', payload),
  selectFfmpegPath: () => ipcRenderer.invoke('ffmpeg:selectPath'),
  loadShortcutValues: () => ipcRenderer.invoke('config:loadShortcutValues'),
  saveShortcutValues: (values: unknown) => ipcRenderer.invoke('config:saveShortcutValues', values),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  acceptDroppedVideo: (filePath: string) => ipcRenderer.invoke('file:acceptDroppedVideo', filePath),
  acceptDroppedVideos: (filePaths: string[]) => ipcRenderer.invoke('file:acceptDroppedVideos', filePaths),
  onMaximizedChange: (callback: MaximizedChangeCallback) => {
    ipcRenderer.on('window:maximized-changed', (_event: IpcRendererEvent, isMaximized: boolean) => {
      callback(isMaximized)
    })
  },
})
