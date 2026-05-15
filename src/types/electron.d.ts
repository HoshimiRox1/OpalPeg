// Electron 桥接类型：声明渲染进程可访问的安全 API 和返回数据结构
export {}

declare global {
  interface SelectedVideoItem {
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

  interface SelectedVideoResult extends SelectedVideoItem {
    canceled: boolean
    videos?: SelectedVideoItem[]
    error?: string
  }

  interface SelectedCourseFolder {
    id: string
    name: string
    path: string
    videoCount: number
    firstVideo?: SelectedVideoItem
    videos?: SelectedVideoItem[]
  }

  interface SelectCourseFolderResult {
    canceled: boolean
    folder?: SelectedCourseFolder
    error?: string
  }

  interface SelectCourseFolderPathResult {
    canceled: boolean
    folderPath?: string
    error?: string
  }

  interface VideoNotesBoundCourseFolder {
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

  interface SaveVideoNotesFoldersResult {
    success: boolean
    error?: string
  }

  interface PersistedVideoNoteEntry {
    id: string
    content: string
    timeSeconds: number
    createdAt: number
  }

  interface SaveVideoNotesEntriesResult {
    success: boolean
    error?: string
  }

  interface SaveFfmpegPathResult {
    success: boolean
    error?: string
  }

  interface SelectFfmpegPathResult {
    canceled: boolean
    directoryPath?: string
    error?: string
  }

  interface ExportVideoNotesMarkdownPayload {
    videoFilePath: string
    videoFileName?: string
    entries: PersistedVideoNoteEntry[]
  }

  interface ExportVideoNotesMarkdownResult {
    success: boolean
    canceled?: boolean
    outputPath?: string
    error?: string
  }

  type ShortcutId = 'addNote' | 'captureFrame' | 'toggleComplete' | 'focusNoteInput'
  type ShortcutValues = Record<ShortcutId, string>

  interface SaveShortcutValuesResult {
    success: boolean
    error?: string
  }

  interface FfmpegStatus {
    ready: boolean
    ffmpegPath?: string
    error?: string
  }

  interface CaptureVideoFramePayload {
    inputPath: string
    timeSeconds: number
  }

  interface CaptureVideoFrameResult {
    success: boolean
    imagePath?: string
    error?: string
  }

  interface TrimVideoPayload {
    inputPath: string
    startTime: number
    endTime: number
    mode?: 'fast' | 'accurate'
  }

  interface TrimVideoResult {
    success: boolean
    outputPath?: string
    error?: string
    aborted?: boolean
  }

  interface TrimVideoProgress {
    percent: number
  }

  type VideoMetadataKey = 'title' | 'artist' | 'album' | 'comment' | 'copyright' | 'date' | 'creation_time'
  type VideoMetadataMap = Partial<Record<VideoMetadataKey, string>>

  interface ReadVideoMetadataResult {
    success: boolean
    metadata?: VideoMetadataMap
    error?: string
  }

  interface UpdateVideoMetadataPayload {
    inputPath: string
    metadata: VideoMetadataMap
  }

  interface UpdateVideoMetadataResult {
    success: boolean
    outputPath?: string
    error?: string
  }

  interface CompressVideoPayload {
    inputPath: string
    targetBitrateKbps: number
    targetAudioBitrateKbps?: number
    sourceBitrateKbps?: number
    sourceAudioBitrateKbps?: number
  }

  interface CompressVideoResult {
    success: boolean
    outputPath?: string
    error?: string
    aborted?: boolean
  }

  interface CancelTaskResult {
    success: boolean
    error?: string
  }

  interface CompressVideoProgress {
    percent: number
  }

  type EnhanceDenoisePreset = 'off' | 'light' | 'medium' | 'strong'
  type EnhanceSharpenPreset = 'off' | 'light' | 'medium' | 'strong'
  type EnhanceScalePreset = 'source-lanczos' | 'source-spline36' | '720p-lanczos' | '1080p-lanczos'
  type EnhanceEncoderPreset = 'h264-fast' | 'h264-balanced' | 'h265-quality'

  interface EnhanceVideoPayload {
    inputPath: string
    denoisePreset: EnhanceDenoisePreset
    sharpenPreset: EnhanceSharpenPreset
    scalePreset: EnhanceScalePreset
    encoderPreset: EnhanceEncoderPreset
  }

  interface EnhanceVideoResult {
    success: boolean
    outputPath?: string
    error?: string
    aborted?: boolean
  }

  interface EnhanceVideoProgress {
    percent: number
  }

  type MergeVideoMode = 'copy' | 'reencode'

  interface MergeVideoPayload {
    inputPaths: string[]
    mode?: MergeVideoMode
    totalDurationSeconds?: number
    targetFps?: number
  }

  interface MergeVideoResult {
    success: boolean
    outputPath?: string
    error?: string
    aborted?: boolean
  }

  interface MergeVideoProgress {
    percent: number
  }

  interface AnonymizeVideoPayload {
    inputPaths: string[]
  }

  interface AnonymizeVideoResult {
    success: boolean
    outputPaths?: string[]
    error?: string
    aborted?: boolean
  }

  interface AnonymizeVideoProgress {
    percent: number
    currentIndex: number
    total: number
    currentFileName?: string
  }

  interface Window {
    electronAPI?: {
      minimize: () => void
      maximize: () => void
      close: () => void
      onMaximizedChange: (callback: (isMaximized: boolean) => void) => void
      checkFfmpeg: () => Promise<FfmpegStatus>
      captureVideoFrameToClipboard: (payload: CaptureVideoFramePayload) => Promise<CaptureVideoFrameResult>
      readVideoMetadata: (inputPath: string) => Promise<ReadVideoMetadataResult>
      updateVideoMetadata: (payload: UpdateVideoMetadataPayload) => Promise<UpdateVideoMetadataResult>
      trimVideo: (payload: TrimVideoPayload) => Promise<TrimVideoResult>
      cancelTrimTask: () => Promise<CancelTaskResult>
      onTrimProgress: (callback: (progress: TrimVideoProgress) => void) => () => void
      compressVideo: (payload: CompressVideoPayload) => Promise<CompressVideoResult>
      cancelCompressTask: () => Promise<CancelTaskResult>
      onCompressProgress: (callback: (progress: CompressVideoProgress) => void) => () => void
      enhanceVideo: (payload: EnhanceVideoPayload) => Promise<EnhanceVideoResult>
      cancelEnhanceTask: () => Promise<CancelTaskResult>
      onEnhanceProgress: (callback: (progress: EnhanceVideoProgress) => void) => () => void
      mergeVideo: (payload: MergeVideoPayload) => Promise<MergeVideoResult>
      cancelMergeTask: () => Promise<CancelTaskResult>
      onMergeProgress: (callback: (progress: MergeVideoProgress) => void) => () => void
      anonymizeVideos: (payload: AnonymizeVideoPayload) => Promise<AnonymizeVideoResult>
      cancelAnonymizeTask: () => Promise<CancelTaskResult>
      onAnonymizeProgress: (callback: (progress: AnonymizeVideoProgress) => void) => () => void
      selectVideo: () => Promise<SelectedVideoResult>
      selectCourseFolder: () => Promise<SelectCourseFolderResult>
      selectCourseFolderPath: () => Promise<SelectCourseFolderPathResult>
      scanCourseFolder: (folderPath: string) => Promise<SelectCourseFolderResult>
      loadVideoNotesFolders: () => Promise<VideoNotesBoundCourseFolder[]>
      saveVideoNotesFolders: (folders: VideoNotesBoundCourseFolder[]) => Promise<SaveVideoNotesFoldersResult>
      loadFfmpegPath: () => Promise<string>
      saveFfmpegPath: (ffmpegPath: string) => Promise<SaveFfmpegPathResult>
      loadVideoNotesEntries: (payload: { folderId: string; folderPath: string; videoFilePath: string }) => Promise<PersistedVideoNoteEntry[]>
      saveVideoNotesEntries: (payload: { folderId: string; folderPath: string; videoFilePath: string; entries: PersistedVideoNoteEntry[] }) => Promise<SaveVideoNotesEntriesResult>
      exportVideoNotesMarkdown: (payload: ExportVideoNotesMarkdownPayload) => Promise<ExportVideoNotesMarkdownResult>
      selectFfmpegPath: () => Promise<SelectFfmpegPathResult>
      loadShortcutValues: () => Promise<ShortcutValues>
      saveShortcutValues: (values: ShortcutValues) => Promise<SaveShortcutValuesResult>
      getPathForFile: (file: File) => string
      acceptDroppedVideo: (filePath: string) => Promise<SelectedVideoResult>
      acceptDroppedVideos: (filePaths: string[]) => Promise<SelectedVideoResult>
    }
  }
}
