// FFmpeg 服务：根据设置页保存的 FFmpeg 目录解析 ffmpeg.exe，并封装视频缩略图、媒体信息、元数据和视频处理能力
import { app, clipboard, nativeImage } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { loadFfmpegPath } from './configService.cjs'

export interface FfmpegStatus {
  ready: boolean
  ffmpegPath?: string
  error?: string
}

export interface ThumbnailResult {
  thumbnailPath?: string
  thumbnailDataUrl?: string
  error?: string
}

export interface PreviewSpriteResult {
  spritePath?: string
  spriteDataUrl?: string
  frameCount?: number
  frameWidth?: number
  frameHeight?: number
  error?: string
}

export interface MediaProbeResult {
  bitrateKbps?: number
  audioBitrateKbps?: number
  durationSeconds?: number
  width?: number
  height?: number
  hasAudio?: boolean
  error?: string
}

export interface CaptureVideoFramePayload {
  inputPath: string
  timeSeconds: number
}

export interface CaptureVideoFrameResult {
  success: boolean
  imagePath?: string
  error?: string
}

export type VideoMetadataKey = 'title' | 'artist' | 'album' | 'comment' | 'copyright' | 'date' | 'creation_time'
export type VideoMetadataMap = Partial<Record<VideoMetadataKey, string>>

export interface ReadVideoMetadataResult {
  success: boolean
  metadata?: VideoMetadataMap
  error?: string
}

export interface UpdateVideoMetadataPayload {
  inputPath: string
  metadata: VideoMetadataMap
}

export interface UpdateVideoMetadataResult {
  success: boolean
  outputPath?: string
  error?: string
}

export interface AnonymizeVideoPayload {
  inputPaths: string[]
}

export interface AnonymizeVideoResult {
  success: boolean
  outputPaths?: string[]
  error?: string
  aborted?: boolean
}

export interface AnonymizeVideoProgress {
  percent: number
  currentIndex: number
  total: number
  currentFileName?: string
}

export interface CompressVideoPayload {
  inputPath: string
  targetBitrateKbps: number
  targetAudioBitrateKbps?: number
  sourceBitrateKbps?: number
  sourceAudioBitrateKbps?: number
}

export interface CompressVideoResult {
  success: boolean
  outputPath?: string
  error?: string
  aborted?: boolean
}

export interface TrimVideoPayload {
  inputPath: string
  startTime: number
  endTime: number
  mode?: 'fast' | 'accurate'
}

export interface TrimVideoResult {
  success: boolean
  outputPath?: string
  error?: string
  aborted?: boolean
}

export interface TrimVideoProgress {
  percent: number
}

export interface CompressVideoProgress {
  percent: number
}

export type EnhanceDenoisePreset = 'off' | 'light' | 'medium' | 'strong'
export type EnhanceSharpenPreset = 'off' | 'light' | 'medium' | 'strong'
export type EnhanceScalePreset = 'source-lanczos' | 'source-spline36' | '720p-lanczos' | '1080p-lanczos'
export type EnhanceEncoderPreset = 'h264-fast' | 'h264-balanced' | 'h265-quality'

export interface EnhanceVideoPayload {
  inputPath: string
  denoisePreset: EnhanceDenoisePreset
  sharpenPreset: EnhanceSharpenPreset
  scalePreset: EnhanceScalePreset
  encoderPreset: EnhanceEncoderPreset
}

export interface EnhanceVideoResult {
  success: boolean
  outputPath?: string
  error?: string
  aborted?: boolean
}

export interface EnhanceVideoProgress {
  percent: number
}

export type MergeVideoMode = 'copy' | 'reencode'

export interface MergeVideoPayload {
  inputPaths: string[]
  mode?: MergeVideoMode
  totalDurationSeconds?: number
  targetFps?: number
}

export interface MergeVideoResult {
  success: boolean
  outputPath?: string
  error?: string
  aborted?: boolean
}

export interface MergeVideoProgress {
  percent: number
}

const THUMBNAIL_DIR_NAME = 'video-thumbnails'
const FRAME_CAPTURE_DIR_NAME = 'video-frame-captures'
const PREVIEW_SPRITE_FRAME_COUNT = 48
const PREVIEW_SPRITE_FRAME_WIDTH = 320
const PREVIEW_SPRITE_FRAME_HEIGHT = 180
const GPU_H264_ENCODERS = ['h264_nvenc', 'h264_qsv', 'h264_amf']
const GPU_H265_ENCODERS = ['hevc_nvenc', 'hevc_qsv', 'hevc_amf']
const VIDEO_METADATA_KEYS: VideoMetadataKey[] = ['title', 'artist', 'album', 'comment', 'copyright', 'date', 'creation_time']
const ACCURATE_SEEK_BACKTRACK_SECONDS = 2
let cachedEncoders: string[] | null = null
type FfmpegTaskType = 'trim' | 'compress' | 'enhance' | 'merge' | 'anonymize'
const runningTaskProcesses: Partial<Record<FfmpegTaskType, ChildProcessWithoutNullStreams>> = {}
const canceledTaskTypes = new Set<FfmpegTaskType>()
const TASK_ABORTED_ERROR = '__TASK_ABORTED__'

// 返回打包产物内自带的 ffmpeg.exe 路径，供免配置开箱即用
function resolveBundledFfmpegExecutablePath(): string {
  return path.join(path.dirname(app.getPath('exe')), 'ffmpeg.exe')
}

// 解析设置页保存的 FFmpeg 目录路径
async function resolveFfmpegDirectoryPath(): Promise<string> {
  return (await loadFfmpegPath()).trim()
}

// 判断指定路径是否指向真实可用的 ffmpeg.exe 文件
async function isUsableFfmpegExecutable(executablePath: string): Promise<boolean> {
  if (!executablePath) return false
  const stats = await fs.stat(executablePath).catch(() => null)
  return Boolean(stats?.isFile())
}

// 解析当前应优先使用的 ffmpeg.exe 路径：先读用户配置，失败时回退到打包内置文件
async function resolveAvailableFfmpegExecutablePath(): Promise<{ executablePath: string; source: 'configured' | 'bundled' | 'missing' }> {
  const configuredDirectoryPath = await resolveFfmpegDirectoryPath()
  const configuredExecutablePath = configuredDirectoryPath ? path.join(configuredDirectoryPath, 'ffmpeg.exe') : ''
  if (await isUsableFfmpegExecutable(configuredExecutablePath)) {
    return { executablePath: configuredExecutablePath, source: 'configured' }
  }

  if (app.isPackaged) {
    const bundledExecutablePath = resolveBundledFfmpegExecutablePath()
    if (await isUsableFfmpegExecutable(bundledExecutablePath)) {
      return { executablePath: bundledExecutablePath, source: 'bundled' }
    }
  }

  return { executablePath: '', source: 'missing' }
}

// 根据设置页目录拼出实际的 ffmpeg.exe 路径
async function resolveFfmpegExecutablePath(): Promise<string> {
  const resolved = await resolveAvailableFfmpegExecutablePath()
  return resolved.executablePath
}

// 执行 ffmpeg 命令并收集失败日志
function runFfmpeg(args: string[], taskType?: FfmpegTaskType): Promise<void> {
  return new Promise((resolve, reject) => {
    void (async () => {
      const ffmpegPath = await resolveFfmpegExecutablePath()
      const child = spawn(ffmpegPath, args, { windowsHide: true })
      if (taskType) runningTaskProcesses[taskType] = child
      const logs: string[] = []

      child.stderr.on('data', (chunk: Buffer) => {
        logs.push(chunk.toString())
      })

      child.on('error', reject)
      child.on('close', (code) => {
        if (taskType && runningTaskProcesses[taskType] === child) {
          delete runningTaskProcesses[taskType]
        }
        if (taskType && canceledTaskTypes.has(taskType)) {
          canceledTaskTypes.delete(taskType)
          reject(new Error(TASK_ABORTED_ERROR))
          return
        }
        if (code === 0) {
          resolve()
          return
        }

        reject(new Error(logs.join('').trim() || `ffmpeg exited with code ${code}`))
      })
    })().catch(reject)
  })
}

// 执行 ffmpeg 命令并返回标准输出
function readFfmpegStdout(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    void (async () => {
      const ffmpegPath = await resolveFfmpegExecutablePath()
      const child = spawn(ffmpegPath, args, { windowsHide: true })
      const chunks: string[] = []
      const logs: string[] = []

      child.stdout.on('data', (chunk: Buffer) => {
        chunks.push(chunk.toString())
      })

      child.stderr.on('data', (chunk: Buffer) => {
        logs.push(chunk.toString())
      })

      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0) {
          resolve(chunks.join(''))
          return
        }

        reject(new Error(logs.join('').trim() || `ffmpeg exited with code ${code}`))
      })
    })().catch(reject)
  })
}

// 检测当前 FFmpeg 可用的视频编码器
async function getAvailableEncoders(): Promise<string[]> {
  if (cachedEncoders) return cachedEncoders

  const output = await readFfmpegStdout(['-hide_banner', '-encoders'])
  cachedEncoders = output
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/).at(1))
    .filter((encoder): encoder is string => Boolean(encoder))

  return cachedEncoders
}

// 默认选择 GPU H.264 编码器，找不到时才回退 CPU
async function resolvePreferredH264Encoder(): Promise<string> {
  const encoders = await getAvailableEncoders()
  return GPU_H264_ENCODERS.find((encoder) => encoders.includes(encoder)) ?? 'libx264'
}

// 根据编码器生成精确剪切参数
function buildAccurateVideoEncodeArgs(encoder: string): string[] {
  if (encoder === 'h264_nvenc') {
    return ['-c:v', encoder, '-preset', 'p4', '-cq', '19']
  }

  if (encoder === 'h264_qsv') {
    return ['-c:v', encoder, '-preset', 'veryfast', '-global_quality', '19']
  }

  if (encoder === 'h264_amf') {
    return ['-c:v', encoder, '-quality', 'speed', '-qp_i', '19', '-qp_p', '21', '-qp_b', '23']
  }

  return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18']
}

// 限制进度日志频率，避免终端刷屏
function shouldLogProgress(percent: number, lastLoggedPercent: number): boolean {
  return percent >= 100 || percent - lastLoggedPercent >= 5
}

// 将 ffmpeg -progress 输出的时间字段换算成秒
function parseProgressSeconds(line: string): number | null {
  const [key, value] = line.trim().split('=')
  if (!key || !value) return null

  if (key === 'out_time_us' || key === 'out_time_ms') {
    const microseconds = Number(value)
    return Number.isFinite(microseconds) ? microseconds / 1_000_000 : null
  }

  if (key === 'out_time') {
    const parts = value.split(':').map((part) => Number(part))
    if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return null
    return parts[0] * 3600 + parts[1] * 60 + parts[2]
  }

  return null
}

// 从 ffmpeg 输入探测日志中解析视频时长、整体码率和音频码率
function parseMediaProbeOutput(output: string): MediaProbeResult {
  const bitrateMatch = /bitrate:\s*(\d+)\s*kb\/s/i.exec(output)
  const durationMatch = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i.exec(output)
  const videoLine = output.split(/\r?\n/).find((line) => /Video:/i.test(line))
  const audioLine = output.split(/\r?\n/).find((line) => /Audio:/i.test(line))
  const audioBitrateMatch = audioLine ? /(\d+)\s*kb\/s/i.exec(audioLine) : null
  const dimensionMatch = videoLine ? /,\s*(\d{2,5})x(\d{2,5})(?:\s|,|\[)/i.exec(videoLine) : null
  const parsedBitrateKbps = bitrateMatch ? Number(bitrateMatch[1]) : Number.NaN
  const parsedAudioBitrateKbps = audioBitrateMatch ? Number(audioBitrateMatch[1]) : Number.NaN
  const parsedWidth = dimensionMatch ? Number(dimensionMatch[1]) : Number.NaN
  const parsedHeight = dimensionMatch ? Number(dimensionMatch[2]) : Number.NaN
  const parsedDurationSeconds = durationMatch
    ? Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3])
    : Number.NaN

  return {
    bitrateKbps: Number.isFinite(parsedBitrateKbps) && parsedBitrateKbps > 0 ? parsedBitrateKbps : undefined,
    audioBitrateKbps: Number.isFinite(parsedAudioBitrateKbps) && parsedAudioBitrateKbps > 0 ? parsedAudioBitrateKbps : undefined,
    durationSeconds: Number.isFinite(parsedDurationSeconds) && parsedDurationSeconds > 0 ? parsedDurationSeconds : undefined,
    width: Number.isFinite(parsedWidth) && parsedWidth > 0 ? parsedWidth : undefined,
    height: Number.isFinite(parsedHeight) && parsedHeight > 0 ? parsedHeight : undefined,
    hasAudio: Boolean(audioLine),
  }
}

// 从 ffmpeg 输入探测日志中解析容器级 Metadata 块
function parseGlobalMetadataOutput(output: string): VideoMetadataMap {
  const metadata: VideoMetadataMap = {}
  const lines = output.split(/\r?\n/)
  let readingGlobalMetadata = false

  for (const line of lines) {
    if (!readingGlobalMetadata && /^\s*Metadata:\s*$/.test(line)) {
      readingGlobalMetadata = true
      continue
    }

    if (!readingGlobalMetadata) continue
    if (/^\s*(Duration:|Stream #|Chapters:)/.test(line)) break

    const match = /^\s{4,}([^:]+?)\s*:\s*(.*)$/.exec(line)
    if (!match) continue

    const key = match[1].trim()
    if (VIDEO_METADATA_KEYS.includes(key as VideoMetadataKey)) {
      metadata[key as VideoMetadataKey] = match[2].trim()
    }
  }

  return metadata
}

// 根据去噪预设返回滤镜表达式
function resolveDenoiseFilter(preset: EnhanceDenoisePreset): string | null {
  if (preset === 'light') return 'hqdn3d=1.2:1.0:3.0:3.0'
  if (preset === 'medium') return 'hqdn3d=2.2:1.8:6.0:6.0'
  if (preset === 'strong') return 'nlmeans=s=2.0:p=7:r=11'
  return null
}

// 根据锐化预设返回滤镜表达式
function resolveSharpenFilter(preset: EnhanceSharpenPreset): string | null {
  if (preset === 'light') return 'unsharp=5:5:0.55:5:5:0.0'
  if (preset === 'medium') return 'unsharp=5:5:0.85:5:5:0.0'
  if (preset === 'strong') return 'unsharp=7:7:1.15:7:7:0.0'
  return null
}

// 根据重采样预设返回 scale 参数
function resolveScaleFilter(preset: EnhanceScalePreset): string {
  if (preset === 'source-spline36') return 'scale=iw:ih:flags=spline'
  if (preset === '720p-lanczos') return 'scale=-2:720:flags=lanczos'
  if (preset === '1080p-lanczos') return 'scale=-2:1080:flags=lanczos'
  return 'scale=iw:ih:flags=lanczos'
}

// 根据编码预设返回编码参数
async function resolvePreferredH265Encoder(): Promise<string> {
  const encoders = await getAvailableEncoders()
  return GPU_H265_ENCODERS.find((encoder) => encoders.includes(encoder)) ?? 'libx265'
}

// 根据选中的 H.264 编码器和质量档位返回编码参数
function buildEnhanceH264EncoderArgs(encoder: string, quality: 'fast' | 'balanced'): string[] {
  if (encoder === 'h264_nvenc') {
    return quality === 'fast'
      ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '24']
      : ['-c:v', 'h264_nvenc', '-preset', 'p5', '-cq', '21']
  }

  if (encoder === 'h264_qsv') {
    return quality === 'fast'
      ? ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', '24']
      : ['-c:v', 'h264_qsv', '-preset', 'fast', '-global_quality', '21']
  }

  if (encoder === 'h264_amf') {
    return quality === 'fast'
      ? ['-c:v', 'h264_amf', '-quality', 'speed', '-qp_i', '24', '-qp_p', '26', '-qp_b', '28']
      : ['-c:v', 'h264_amf', '-quality', 'balanced', '-qp_i', '21', '-qp_p', '23', '-qp_b', '25']
  }

  return quality === 'fast'
    ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22']
    : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20']
}

// 根据选中的 H.265 编码器返回编码参数
function buildEnhanceH265EncoderArgs(encoder: string): string[] {
  if (encoder === 'hevc_nvenc') {
    return ['-c:v', 'hevc_nvenc', '-preset', 'p5', '-cq', '24']
  }

  if (encoder === 'hevc_qsv') {
    return ['-c:v', 'hevc_qsv', '-preset', 'fast', '-global_quality', '24']
  }

  if (encoder === 'hevc_amf') {
    return ['-c:v', 'hevc_amf', '-quality', 'balanced', '-qp_i', '24', '-qp_p', '26', '-qp_b', '28']
  }

  return ['-c:v', 'libx265', '-preset', 'medium', '-crf', '24']
}

// 根据编码预设优先选择 GPU 编码器，不可用时自动回退 CPU
async function resolveEnhanceEncoderArgs(preset: EnhanceEncoderPreset): Promise<{ args: string[]; encoder: string; useGpu: boolean }> {
  if (preset === 'h265-quality') {
    const encoder = await resolvePreferredH265Encoder()
    return {
      args: buildEnhanceH265EncoderArgs(encoder),
      encoder,
      useGpu: encoder !== 'libx265',
    }
  }

  const encoder = await resolvePreferredH264Encoder()
  return {
    args: buildEnhanceH264EncoderArgs(encoder, preset === 'h264-fast' ? 'fast' : 'balanced'),
    encoder,
    useGpu: encoder !== 'libx264',
  }
}

// 合并增强滤镜链，保持顺序：去噪 -> 锐化 -> 重采样
function buildEnhanceFilterGraph(payload: EnhanceVideoPayload): string {
  const filters: string[] = []
  const denoiseFilter = resolveDenoiseFilter(payload.denoisePreset)
  const sharpenFilter = resolveSharpenFilter(payload.sharpenPreset)
  if (denoiseFilter) filters.push(denoiseFilter)
  if (sharpenFilter) filters.push(sharpenFilter)
  filters.push(resolveScaleFilter(payload.scalePreset))
  return filters.join(',')
}

// 执行 ffmpeg 命令，并根据 -progress pipe:1 推送处理进度
function runFfmpegWithProgress(
  args: string[],
  duration: number,
  onProgress?: (progress: TrimVideoProgress) => void,
  onProgressLog?: (progress: TrimVideoProgress) => void,
  taskType?: FfmpegTaskType,
): Promise<void> {
  return new Promise((resolve, reject) => {
    void (async () => {
      const ffmpegPath = await resolveFfmpegExecutablePath()
      const child = spawn(ffmpegPath, args, { windowsHide: true })
      if (taskType) runningTaskProcesses[taskType] = child
      const logs: string[] = []
      let stdoutBuffer = ''
      let lastLoggedPercent = -5

      child.stdout.on('data', (chunk: Buffer) => {
        stdoutBuffer += chunk.toString()
        const lines = stdoutBuffer.split(/\r?\n/)
        stdoutBuffer = lines.pop() ?? ''

        lines.forEach((line) => {
          const seconds = parseProgressSeconds(line)
          if (seconds === null || duration <= 0) return

          const percent = Math.min(Math.max((seconds / duration) * 100, 0), 100)
          onProgress?.({ percent })
          if (shouldLogProgress(percent, lastLoggedPercent)) {
            lastLoggedPercent = percent
            onProgressLog?.({ percent })
          }
        })
      })

      child.stderr.on('data', (chunk: Buffer) => {
        logs.push(chunk.toString())
      })

      child.on('error', reject)
      child.on('close', (code) => {
        if (taskType && runningTaskProcesses[taskType] === child) {
          delete runningTaskProcesses[taskType]
        }
        if (taskType && canceledTaskTypes.has(taskType)) {
          canceledTaskTypes.delete(taskType)
          reject(new Error(TASK_ABORTED_ERROR))
          return
        }
        if (code === 0) {
          onProgress?.({ percent: 100 })
          if (lastLoggedPercent < 100) {
            onProgressLog?.({ percent: 100 })
          }
          resolve()
          return
        }

        reject(new Error(logs.join('').trim() || `ffmpeg exited with code ${code}`))
      })
    })().catch(reject)
  })
}

// 判断错误是否由用户主动中止触发
function isTaskAbortedError(error: unknown): boolean {
  return error instanceof Error && error.message === TASK_ABORTED_ERROR
}

// 删除中止后残留的未完成输出文件
async function cleanupAbortedOutput(outputPath: string): Promise<void> {
  const outputExists = await fs.stat(outputPath).then(() => true).catch(() => false)
  if (!outputExists) return
  await fs.unlink(outputPath).catch(() => null)
}

// 取消正在执行的 FFmpeg 任务
function cancelRunningTask(taskType: FfmpegTaskType): { success: boolean; error?: string } {
  const process = runningTaskProcesses[taskType]
  if (!process || process.killed) {
    return { success: false, error: '当前没有可中止的任务' }
  }

  try {
    canceledTaskTypes.add(taskType)
    process.kill('SIGTERM')
    delete runningTaskProcesses[taskType]
    return { success: true }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : '中止任务失败' }
  }
}

// 检查设置页保存的目录内是否存在 ffmpeg.exe
export async function checkFfmpeg(): Promise<FfmpegStatus> {
  const configuredDirectoryPath = await resolveFfmpegDirectoryPath()
  const resolved = await resolveAvailableFfmpegExecutablePath()
  if (!resolved.executablePath) {
    if (configuredDirectoryPath) {
      return { ready: false, ffmpegPath: configuredDirectoryPath, error: '设置目录下未找到 ffmpeg.exe，且应用内未发现内置 ffmpeg.exe' }
    }

    return { ready: false, ffmpegPath: '', error: app.isPackaged ? '尚未发现可用 FFmpeg：设置页未配置目录，且应用目录内未发现内置 ffmpeg.exe' : '尚未在设置页配置 FFmpeg 目录' }
  }

  const resolvedDirectoryPath = path.dirname(resolved.executablePath)
  return { ready: true, ffmpegPath: resolvedDirectoryPath }
}

// 生成稳定的缩略图输出路径，避免不同视频文件名冲突
async function getThumbnailPath(videoPath: string): Promise<string> {
  const thumbnailDir = path.join(app.getPath('userData'), THUMBNAIL_DIR_NAME)
  await fs.mkdir(thumbnailDir, { recursive: true })

  const hash = createHash('sha1').update(videoPath).digest('hex').slice(0, 16)
  return path.join(thumbnailDir, `${hash}.jpg`)
}

// 生成稳定的横向预览拼图路径
async function getPreviewSpritePath(videoPath: string): Promise<string> {
  const thumbnailDir = path.join(app.getPath('userData'), THUMBNAIL_DIR_NAME)
  await fs.mkdir(thumbnailDir, { recursive: true })

  const hash = createHash('sha1')
    .update(`${videoPath}:${PREVIEW_SPRITE_FRAME_COUNT}:${PREVIEW_SPRITE_FRAME_WIDTH}x${PREVIEW_SPRITE_FRAME_HEIGHT}`)
    .digest('hex')
    .slice(0, 16)
  return path.join(thumbnailDir, `${hash}-sprite.jpg`)
}

// 生成当前帧截图输出路径
async function getFrameCapturePath(videoPath: string, timeSeconds: number): Promise<string> {
  const captureDir = path.join(app.getPath('userData'), FRAME_CAPTURE_DIR_NAME)
  await fs.mkdir(captureDir, { recursive: true })

  const timeLabel = Math.floor(Math.max(timeSeconds, 0) * 1000).toString().padStart(8, '0')
  const hash = createHash('sha1').update(`${videoPath}:${timeLabel}`).digest('hex').slice(0, 16)
  return path.join(captureDir, `${hash}-${timeLabel}.png`)
}

// 截取视频当前帧并写入系统剪贴板
export async function captureVideoFrameToClipboard(payload: CaptureVideoFramePayload): Promise<CaptureVideoFrameResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { success: false, error: status.error ?? 'FFmpeg 不可用，无法截图' }
  }

  const inputStats = await fs.stat(payload.inputPath).catch(() => null)
  if (!inputStats?.isFile()) {
    return { success: false, error: '输入视频不存在' }
  }

  const timeSeconds = Number.isFinite(payload.timeSeconds) ? Math.max(payload.timeSeconds, 0) : 0
  const imagePath = await getFrameCapturePath(payload.inputPath, timeSeconds)

  try {
    console.info(`[INFO] frame-capture:input ${payload.inputPath}`)
    console.info(`[INFO] frame-capture:time ${timeSeconds.toFixed(3)}s`)
    await runFfmpeg([
      '-y',
      '-i',
      payload.inputPath,
      '-ss',
      timeSeconds.toFixed(3),
      '-map',
      '0:v:0',
      '-frames:v',
      '1',
      imagePath,
    ])

    const image = nativeImage.createFromPath(imagePath)
    if (image.isEmpty()) {
      return { success: false, error: '截图生成失败' }
    }

    clipboard.writeImage(image)
    console.info(`[INFO] frame-capture:copied ${imagePath}`)
    return { success: true, imagePath }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '截图失败',
    }
  }
}

// 截取视频第一帧，返回本地缩略图路径
export async function createVideoThumbnail(videoPath: string): Promise<ThumbnailResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { error: status.error ?? 'FFmpeg 不可用，无法生成预览图' }
  }

  const thumbnailPath = await getThumbnailPath(videoPath)
  try {
    await runFfmpeg([
      '-y',
      '-i',
      videoPath,
      '-frames:v',
      '1',
      '-q:v',
      '3',
      thumbnailPath,
    ])
    const imageBuffer = await fs.readFile(thumbnailPath)
    return {
      thumbnailPath,
      thumbnailDataUrl: `data:image/jpeg;base64,${imageBuffer.toString('base64')}`,
    }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : '视频预览图生成失败',
    }
  }
}

// 为课程卡片生成横向预览帧拼图，前端可按鼠标位置切换 background-position
export async function createVideoPreviewSprite(videoPath: string, durationSeconds?: number): Promise<PreviewSpriteResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { error: status.error ?? 'FFmpeg 不可用，无法生成预览拼图' }
  }

  if (!durationSeconds || durationSeconds <= 0) {
    return { error: '未能读取视频时长，无法生成预览拼图' }
  }

  const spritePath = await getPreviewSpritePath(videoPath)
  const existingSprite = await fs.stat(spritePath).catch(() => null)
  if (existingSprite?.isFile()) {
    const imageBuffer = await fs.readFile(spritePath)
    return {
      spritePath,
      spriteDataUrl: `data:image/jpeg;base64,${imageBuffer.toString('base64')}`,
      frameCount: PREVIEW_SPRITE_FRAME_COUNT,
      frameWidth: PREVIEW_SPRITE_FRAME_WIDTH,
      frameHeight: PREVIEW_SPRITE_FRAME_HEIGHT,
    }
  }

  const previewFps = PREVIEW_SPRITE_FRAME_COUNT / durationSeconds
  const previewFilter = [
    `fps=${previewFps.toFixed(6)}`,
    `scale=${PREVIEW_SPRITE_FRAME_WIDTH}:${PREVIEW_SPRITE_FRAME_HEIGHT}:force_original_aspect_ratio=decrease`,
    `pad=${PREVIEW_SPRITE_FRAME_WIDTH}:${PREVIEW_SPRITE_FRAME_HEIGHT}:(ow-iw)/2:(oh-ih)/2`,
    `tile=${PREVIEW_SPRITE_FRAME_COUNT}x1`,
  ].join(',')

  try {
    await runFfmpeg([
      '-y',
      '-i',
      videoPath,
      '-vf',
      previewFilter,
      '-frames:v',
      '1',
      '-q:v',
      '3',
      spritePath,
    ])
    const imageBuffer = await fs.readFile(spritePath)
    return {
      spritePath,
      spriteDataUrl: `data:image/jpeg;base64,${imageBuffer.toString('base64')}`,
      frameCount: PREVIEW_SPRITE_FRAME_COUNT,
      frameWidth: PREVIEW_SPRITE_FRAME_WIDTH,
      frameHeight: PREVIEW_SPRITE_FRAME_HEIGHT,
    }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : '视频预览拼图生成失败',
    }
  }
}

// 读取当前视频的整体码率，供压缩面板作为输出码率上限
export async function probeMedia(videoPath: string): Promise<MediaProbeResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { error: status.error ?? 'FFmpeg 不可用，无法读取媒体信息' }
  }

  const inputStats = await fs.stat(videoPath).catch(() => null)
  if (!inputStats?.isFile()) {
    return { error: '输入视频不存在' }
  }

  try {
    await runFfmpeg(['-hide_banner', '-i', videoPath])
    return {}
  } catch (error) {
    const output = error instanceof Error ? error.message : ''
    const mediaInfo = parseMediaProbeOutput(output)

    if (mediaInfo.bitrateKbps || mediaInfo.audioBitrateKbps || mediaInfo.durationSeconds) {
      return mediaInfo
    }

    return { error: '未能从视频中读取码率' }
  }
}

// 生成不覆盖原文件的压缩输出路径
async function resolveCompressOutputPath(
  inputPath: string,
  targetBitrateKbps: number,
  targetAudioBitrateKbps?: number,
): Promise<string> {
  const parsedPath = path.parse(inputPath)
  const safeBitrate = Math.max(Math.round(targetBitrateKbps), 1)
  const safeAudioBitrate = targetAudioBitrateKbps ? Math.max(Math.round(targetAudioBitrateKbps), 1) : 0
  const baseName = safeAudioBitrate > 0
    ? `${parsedPath.name}_compress_${safeBitrate}k_${safeAudioBitrate}ak`
    : `${parsedPath.name}_compress_${safeBitrate}k`
  let outputPath = path.join(parsedPath.dir, `${baseName}.mp4`)
  let index = 1

  while (await fs.stat(outputPath).then(() => true).catch(() => false)) {
    outputPath = path.join(parsedPath.dir, `${baseName}_${index}.mp4`)
    index += 1
  }

  return outputPath
}

// 生成不覆盖原文件的画质增强输出路径
async function resolveEnhanceOutputPath(inputPath: string): Promise<string> {
  const parsedPath = path.parse(inputPath)
  const baseName = `${parsedPath.name}_enhance`
  let outputPath = path.join(parsedPath.dir, `${baseName}.mp4`)
  let index = 1

  while (await fs.stat(outputPath).then(() => true).catch(() => false)) {
    outputPath = path.join(parsedPath.dir, `${baseName}_${index}.mp4`)
    index += 1
  }

  return outputPath
}

// 生成不覆盖原文件的合并输出路径
async function resolveMergeOutputPath(inputPath: string): Promise<string> {
  const parsedPath = path.parse(inputPath)
  const baseName = `${parsedPath.name}_merge`
  let outputPath = path.join(parsedPath.dir, `${baseName}.mp4`)
  let index = 1

  while (await fs.stat(outputPath).then(() => true).catch(() => false)) {
    outputPath = path.join(parsedPath.dir, `${baseName}_${index}.mp4`)
    index += 1
  }

  return outputPath
}

// 生成不覆盖原文件的元数据输出路径，默认保留原容器扩展名
async function resolveMetadataOutputPath(inputPath: string): Promise<string> {
  const parsedPath = path.parse(inputPath)
  const baseName = `${parsedPath.name}_metadata`
  const extension = parsedPath.ext || '.mp4'
  let outputPath = path.join(parsedPath.dir, `${baseName}${extension}`)
  let index = 1

  while (await fs.stat(outputPath).then(() => true).catch(() => false)) {
    outputPath = path.join(parsedPath.dir, `${baseName}_${index}${extension}`)
    index += 1
  }

  return outputPath
}

// 只有 MP4/MOV 类容器需要 faststart，其他格式直接流复制写元数据
function shouldApplyFaststart(outputPath: string): boolean {
  return ['.mp4', '.m4v', '.mov'].includes(path.extname(outputPath).toLowerCase())
}

// 生成单文件匿化输出路径：源文件所在目录 / 原文件名_anonymized.扩展名
async function resolveSingleAnonymizeOutputPath(inputPath: string): Promise<string> {
  const parsedPath = path.parse(inputPath)
  const baseName = `${parsedPath.name}_anonymized`
  let outputPath = path.join(parsedPath.dir, `${baseName}${parsedPath.ext}`)
  let index = 1

  while (await fs.stat(outputPath).then(() => true).catch(() => false)) {
    outputPath = path.join(parsedPath.dir, `${baseName}_${index}${parsedPath.ext}`)
    index += 1
  }

  return outputPath
}

// 生成批量匿化输出目录，统一放在第一个选中视频所在目录的 output 文件夹
async function resolveBatchAnonymizeOutputDir(inputPath: string): Promise<string> {
  const parsedPath = path.parse(inputPath)
  const outputDir = path.join(parsedPath.dir, 'output')
  await fs.mkdir(outputDir, { recursive: true })
  return outputDir
}

// 生成批量匿化输出路径，避免同名输入在同一 output 目录内互相覆盖
function resolveBatchAnonymizeOutputPath(inputPath: string, outputDir: string, usedOutputPaths: Set<string>): string {
  const parsedPath = path.parse(inputPath)
  let outputPath = path.join(outputDir, parsedPath.base)
  let index = 1

  while (usedOutputPaths.has(outputPath.toLowerCase())) {
    outputPath = path.join(outputDir, `${parsedPath.name}_${index}${parsedPath.ext}`)
    index += 1
  }

  usedOutputPaths.add(outputPath.toLowerCase())
  return outputPath
}

// 为 concat demuxer 生成临时文件列表，Windows 路径统一转成正斜杠避免转义歧义
async function createConcatListFile(inputPaths: string[]): Promise<string> {
  const mergeTempDir = await fs.mkdtemp(path.join(app.getPath('temp'), 'opalpeg-merge-'))
  const listPath = path.join(mergeTempDir, 'inputs.txt')
  const listContent = inputPaths
    .map((inputPath) => {
      const normalizedPath = inputPath.replace(/\\/g, '/').replace(/'/g, "\\'")
      return `file '${normalizedPath}'`
    })
    .join('\n')

  await fs.writeFile(listPath, `${listContent}\n`, 'utf8')
  return listPath
}

// 合并任务默认使用 GPU 优先的 H.264 编码参数
function buildMergeVideoEncodeArgs(encoder: string): string[] {
  if (encoder === 'h264_nvenc') {
    return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-cq', '22']
  }

  if (encoder === 'h264_qsv') {
    return ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', '22']
  }

  if (encoder === 'h264_amf') {
    return ['-c:v', 'h264_amf', '-quality', 'speed', '-qp_i', '22', '-qp_p', '24', '-qp_b', '26']
  }

  return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22']
}

// 取偶数尺寸，避免 H.264 编码器拒绝奇数宽高
function normalizeEvenDimension(value: number | undefined, fallback: number): number {
  const sourceValue = value && Number.isFinite(value) && value > 0 ? value : fallback
  return Math.max(2, Math.floor(sourceValue / 2) * 2)
}

// 构建稳定合并用的 concat filter：每段先归零时间戳，再统一帧率、尺寸、像素格式和音频采样
function buildMergeConcatFilterGraph(mediaInfos: MediaProbeResult[], targetFps: number): string {
  const targetWidth = normalizeEvenDimension(mediaInfos[0]?.width, 1280)
  const targetHeight = normalizeEvenDimension(mediaInfos[0]?.height, 720)
  const videoLabels: string[] = []
  const audioLabels: string[] = []
  const filters: string[] = []

  mediaInfos.forEach((mediaInfo, index) => {
    const duration = Math.max(mediaInfo.durationSeconds ?? 0, 0.1)
    const videoLabel = `v${index}`
    const audioLabel = `a${index}`

    filters.push(
      `[${index}:v:0]setpts=PTS-STARTPTS,fps=${targetFps},scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=decrease,pad=${targetWidth}:${targetHeight}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[${videoLabel}]`,
    )

    if (mediaInfo.hasAudio) {
      filters.push(
        `[${index}:a:0]asetpts=PTS-STARTPTS,aresample=48000,apad,atrim=duration=${duration.toFixed(3)}[${audioLabel}]`,
      )
    } else {
      filters.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${duration.toFixed(3)},asetpts=PTS-STARTPTS[${audioLabel}]`,
      )
    }

    videoLabels.push(`[${videoLabel}]`)
    audioLabels.push(`[${audioLabel}]`)
  })

  filters.push(`${videoLabels.map((label, index) => `${label}${audioLabels[index]}`).join('')}concat=n=${mediaInfos.length}:v=1:a=1[outv][outa]`)
  return filters.join(';')
}

// 按目标码率压缩视频，输出 H.264/AAC MP4 并推送进度
export async function compressVideo(
  payload: CompressVideoPayload,
  onProgress?: (progress: CompressVideoProgress) => void,
): Promise<CompressVideoResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { success: false, error: status.error ?? 'FFmpeg 不可用，无法压缩视频' }
  }

  const inputStats = await fs.stat(payload.inputPath).catch(() => null)
  if (!inputStats?.isFile()) {
    return { success: false, error: '输入视频不存在' }
  }

  const targetBitrateKbps = Math.round(payload.targetBitrateKbps)
  if (!Number.isFinite(targetBitrateKbps) || targetBitrateKbps <= 0) {
    return { success: false, error: '目标码率无效' }
  }

  const targetAudioBitrateKbps = payload.targetAudioBitrateKbps
    ? Math.round(payload.targetAudioBitrateKbps)
    : undefined
  if (targetAudioBitrateKbps !== undefined && (!Number.isFinite(targetAudioBitrateKbps) || targetAudioBitrateKbps <= 0)) {
    return { success: false, error: '目标音频码率无效' }
  }

  const mediaInfo = await probeMedia(payload.inputPath)
  const sourceBitrateKbps = payload.sourceBitrateKbps ?? mediaInfo.bitrateKbps
  const sourceAudioBitrateKbps = payload.sourceAudioBitrateKbps ?? mediaInfo.audioBitrateKbps
  if (sourceBitrateKbps && targetBitrateKbps > sourceBitrateKbps) {
    return { success: false, error: '目标视频码率不能高于源视频码率' }
  }
  if (sourceAudioBitrateKbps && targetAudioBitrateKbps && targetAudioBitrateKbps > sourceAudioBitrateKbps) {
    return { success: false, error: '目标音频码率不能高于源音频码率' }
  }
  if (
    sourceBitrateKbps &&
    targetBitrateKbps >= sourceBitrateKbps &&
    (!sourceAudioBitrateKbps || !targetAudioBitrateKbps || targetAudioBitrateKbps >= sourceAudioBitrateKbps)
  ) {
    return { success: false, error: '至少需要降低视频码率或音频码率' }
  }

  const durationSeconds = mediaInfo.durationSeconds ?? 0
  if (durationSeconds <= 0) {
    return { success: false, error: mediaInfo.error ?? '未能读取视频时长，无法显示压缩进度' }
  }

  const outputPath = await resolveCompressOutputPath(payload.inputPath, targetBitrateKbps, targetAudioBitrateKbps)
  const maxRateKbps = targetBitrateKbps
  const bufferSizeKbps = Math.max(targetBitrateKbps * 2, targetBitrateKbps + 1)
  const audioArgs = targetAudioBitrateKbps
    ? ['-c:a', 'aac', '-b:a', `${targetAudioBitrateKbps}k`]
    : ['-c:a', 'copy']

  try {
    console.info('[INFO] compress:start')
    console.info(`[INFO] compress:input ${payload.inputPath}`)
    console.info(`[INFO] compress:output ${outputPath}`)
    console.info(`[INFO] compress:bitrate video source=${sourceBitrateKbps ?? 'unknown'}k target=${targetBitrateKbps}k`)
    console.info(`[INFO] compress:bitrate audio source=${sourceAudioBitrateKbps ?? 'unknown'}k target=${targetAudioBitrateKbps ?? 'copy'}k`)
    await runFfmpegWithProgress([
      '-y',
      '-i',
      payload.inputPath,
      '-progress',
      'pipe:1',
      '-nostats',
      '-map',
      '0:v:0',
      '-map',
      '0:a?',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-b:v',
      `${targetBitrateKbps}k`,
      '-maxrate',
      `${maxRateKbps}k`,
      '-bufsize',
      `${bufferSizeKbps}k`,
      ...audioArgs,
      '-movflags',
      '+faststart',
      outputPath,
    ], durationSeconds, onProgress, (progress) => {
      console.info(`[INFO] compress:progress ${progress.percent.toFixed(0)}%`)
    }, 'compress')

    console.info(`[INFO] compress:done ${outputPath}`)
    return { success: true, outputPath }
  } catch (error) {
    if (isTaskAbortedError(error)) {
      await cleanupAbortedOutput(outputPath)
      console.warn('[WARN] compress:aborted by user')
      return { success: false, aborted: true, error: '任务已中止' }
    }
    console.error(`[ERROR] compress:failed ${error instanceof Error ? error.message : '视频压缩失败'}`)
    return {
      success: false,
      error: error instanceof Error ? error.message : '视频压缩失败',
    }
  }
}

// 读取视频容器级元数据，供前端表单初始化
export async function readVideoMetadata(inputPath: string): Promise<ReadVideoMetadataResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { success: false, error: status.error ?? 'FFmpeg 不可用，无法读取元数据' }
  }

  const inputStats = await fs.stat(inputPath).catch(() => null)
  if (!inputStats?.isFile()) {
    return { success: false, error: '输入视频不存在' }
  }

  try {
    await runFfmpeg(['-hide_banner', '-i', inputPath])
    return { success: true, metadata: {} }
  } catch (error) {
    const output = error instanceof Error ? error.message : ''
    return { success: true, metadata: parseGlobalMetadataOutput(output) }
  }
}

// 使用流复制写入容器级元数据，避免重新编码视频和音频
export async function updateVideoMetadata(payload: UpdateVideoMetadataPayload): Promise<UpdateVideoMetadataResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { success: false, error: status.error ?? 'FFmpeg 不可用，无法写入元数据' }
  }

  const inputStats = await fs.stat(payload.inputPath).catch(() => null)
  if (!inputStats?.isFile()) {
    return { success: false, error: '输入视频不存在' }
  }

  const metadataArgs = VIDEO_METADATA_KEYS.flatMap((key) => {
    const value = payload.metadata[key]
    if (value === undefined) return []
    return ['-metadata', `${key}=${value.replace(/[\r\n]+/g, ' ').trim()}`]
  })
  if (metadataArgs.length === 0) {
    return { success: false, error: '没有可写入的元数据字段' }
  }

  const outputPath = await resolveMetadataOutputPath(payload.inputPath)
  const faststartArgs = shouldApplyFaststart(outputPath) ? ['-movflags', '+faststart'] : []

  try {
    console.info('[INFO] metadata:start')
    console.info(`[INFO] metadata:input ${payload.inputPath}`)
    console.info(`[INFO] metadata:output ${outputPath}`)
    VIDEO_METADATA_KEYS.forEach((key) => {
      if (payload.metadata[key] !== undefined) console.info(`[INFO] metadata:set ${key}=${payload.metadata[key]}`)
    })
    await runFfmpeg([
      '-y',
      '-i',
      payload.inputPath,
      '-map',
      '0',
      '-c',
      'copy',
      ...metadataArgs,
      ...faststartArgs,
      outputPath,
    ])

    console.info(`[INFO] metadata:done ${outputPath}`)
    return { success: true, outputPath }
  } catch (error) {
    await cleanupAbortedOutput(outputPath)
    console.error(`[ERROR] metadata:failed ${error instanceof Error ? error.message : '元数据写入失败'}`)
    return {
      success: false,
      error: error instanceof Error ? error.message : '元数据写入失败',
    }
  }
}

// 清空所选视频全局元数据，使用流复制避免画质损失
export async function anonymizeVideos(
  payload: AnonymizeVideoPayload,
  onProgress?: (progress: AnonymizeVideoProgress) => void,
): Promise<AnonymizeVideoResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { success: false, error: status.error ?? 'FFmpeg 不可用，无法执行视频匿化' }
  }

  const inputPaths = payload.inputPaths.filter((inputPath) => typeof inputPath === 'string' && inputPath.trim().length > 0)
  if (inputPaths.length === 0) {
    return { success: false, error: '至少需要选择一个视频' }
  }

  for (const inputPath of inputPaths) {
    const inputStats = await fs.stat(inputPath).catch(() => null)
    if (!inputStats?.isFile()) {
      return { success: false, error: `输入视频不存在：${inputPath}` }
    }
  }

  const outputPaths: string[] = []
  const total = inputPaths.length
  const batchOutputDir = total > 1 ? await resolveBatchAnonymizeOutputDir(inputPaths[0]) : null
  const usedOutputPaths = new Set<string>()

  try {
    console.info('[INFO] anonymize:start')
    console.info(`[INFO] anonymize:inputs ${total}`)
    console.info(`[INFO] anonymize:mode ${total > 1 ? 'batch output' : 'single file suffix'}`)
    if (batchOutputDir) console.info(`[INFO] anonymize:output_dir ${batchOutputDir}`)

    for (let index = 0; index < inputPaths.length; index += 1) {
      const inputPath = inputPaths[index]
      const outputPath = batchOutputDir
        ? resolveBatchAnonymizeOutputPath(inputPath, batchOutputDir, usedOutputPaths)
        : await resolveSingleAnonymizeOutputPath(inputPath)
      const currentFileName = path.basename(inputPath)
      const startPercent = (index / total) * 100
      onProgress?.({ percent: startPercent, currentIndex: index + 1, total, currentFileName })

      console.info(`[INFO] anonymize:input[${index + 1}] ${inputPath}`)
      console.info(`[INFO] anonymize:output[${index + 1}] ${outputPath}`)
      await runFfmpeg([
        '-i',
        inputPath,
        '-c',
        'copy',
        '-map_metadata',
        '-1',
        outputPath,
        '-y',
      ], 'anonymize')

      outputPaths.push(outputPath)
      const donePercent = ((index + 1) / total) * 100
      onProgress?.({ percent: donePercent, currentIndex: index + 1, total, currentFileName })
      console.info(`[INFO] anonymize:progress ${donePercent.toFixed(0)}%`)
    }

    console.info('[INFO] anonymize:done')
    return { success: true, outputPaths }
  } catch (error) {
    if (isTaskAbortedError(error)) {
      console.warn('[WARN] anonymize:aborted by user')
      return { success: false, aborted: true, error: '任务已中止', outputPaths }
    }
    console.error(`[ERROR] anonymize:failed ${error instanceof Error ? error.message : '视频匿化失败'}`)
    return {
      success: false,
      outputPaths,
      error: error instanceof Error ? error.message : '视频匿化失败',
    }
  }
}

// 按预设执行非 AI 画质增强（去噪、锐化、重采样、重编码）并推送进度
export async function enhanceVideo(
  payload: EnhanceVideoPayload,
  onProgress?: (progress: EnhanceVideoProgress) => void,
): Promise<EnhanceVideoResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { success: false, error: status.error ?? 'FFmpeg 不可用，无法执行画质增强' }
  }

  const inputStats = await fs.stat(payload.inputPath).catch(() => null)
  if (!inputStats?.isFile()) {
    return { success: false, error: '输入视频不存在' }
  }

  const mediaInfo = await probeMedia(payload.inputPath)
  const durationSeconds = mediaInfo.durationSeconds ?? 0
  if (durationSeconds <= 0) {
    return { success: false, error: mediaInfo.error ?? '未能读取视频时长，无法显示增强进度' }
  }

  const outputPath = await resolveEnhanceOutputPath(payload.inputPath)
  const filterGraph = buildEnhanceFilterGraph(payload)
  const encoderConfig = await resolveEnhanceEncoderArgs(payload.encoderPreset)

  try {
    console.info('[INFO] enhance:start')
    console.info(`[INFO] enhance:input ${payload.inputPath}`)
    console.info(`[INFO] enhance:output ${outputPath}`)
    console.info(`[INFO] enhance:preset denoise=${payload.denoisePreset} sharpen=${payload.sharpenPreset} scale=${payload.scalePreset} encoder=${payload.encoderPreset}`)
    console.info(`[INFO] enhance:encoder selected=${encoderConfig.encoder}${encoderConfig.useGpu ? ' (GPU)' : ' (CPU fallback)'}`)
    console.info(`[INFO] enhance:filter ${filterGraph}`)
    await runFfmpegWithProgress([
      '-y',
      '-i',
      payload.inputPath,
      '-progress',
      'pipe:1',
      '-nostats',
      '-map',
      '0:v:0',
      '-map',
      '0:a?',
      '-vf',
      filterGraph,
      ...encoderConfig.args,
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      outputPath,
    ], durationSeconds, onProgress, (progress) => {
      console.info(`[INFO] enhance:progress ${progress.percent.toFixed(0)}%`)
    }, 'enhance')

    console.info(`[INFO] enhance:done ${outputPath}`)
    return { success: true, outputPath }
  } catch (error) {
    if (isTaskAbortedError(error)) {
      await cleanupAbortedOutput(outputPath)
      console.warn('[WARN] enhance:aborted by user')
      return { success: false, aborted: true, error: '任务已中止' }
    }
    console.error(`[ERROR] enhance:failed ${error instanceof Error ? error.message : '画质增强失败'}`)
    return {
      success: false,
      error: error instanceof Error ? error.message : '画质增强失败',
    }
  }
}

// 按队列顺序合并多个视频，默认 GPU 优先重编码输出 H.264/AAC MP4
export async function mergeVideo(
  payload: MergeVideoPayload,
  onProgress?: (progress: MergeVideoProgress) => void,
): Promise<MergeVideoResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { success: false, error: status.error ?? 'FFmpeg 不可用，无法合并视频' }
  }

  const inputPaths = payload.inputPaths.filter((inputPath) => typeof inputPath === 'string' && inputPath.trim().length > 0)
  if (inputPaths.length < 2) {
    return { success: false, error: '至少需要两个视频才能合并' }
  }

  for (const inputPath of inputPaths) {
    const inputStats = await fs.stat(inputPath).catch(() => null)
    if (!inputStats?.isFile()) {
      return { success: false, error: `输入视频不存在：${inputPath}` }
    }
  }

  const mergeMode = payload.mode ?? 'reencode'
  const targetFps = payload.targetFps && Number.isFinite(payload.targetFps)
    ? Math.min(Math.max(Math.round(payload.targetFps), 1), 240)
    : 60
  const mediaInfos = await Promise.all(inputPaths.map((inputPath) => probeMedia(inputPath)))
  const durationSeconds = payload.totalDurationSeconds && Number.isFinite(payload.totalDurationSeconds) && payload.totalDurationSeconds > 0
    ? payload.totalDurationSeconds
    : mediaInfos.reduce((sum, mediaInfo) => sum + (mediaInfo.durationSeconds ?? 0), 0)
  if (durationSeconds <= 0) {
    return { success: false, error: '未能读取合并队列总时长，无法显示合并进度' }
  }

  const outputPath = await resolveMergeOutputPath(inputPaths[0])
  const listPath = mergeMode === 'copy' ? await createConcatListFile(inputPaths) : null

  try {
    console.info(`[INFO] merge:start mode=${mergeMode}`)
    console.info(`[INFO] merge:inputs ${inputPaths.length}`)
    inputPaths.forEach((inputPath, index) => console.info(`[INFO] merge:input[${index + 1}] ${inputPath}`))
    if (listPath) console.info(`[INFO] merge:list ${listPath}`)
    console.info(`[INFO] merge:output ${outputPath}`)
    console.info(`[INFO] merge:duration ${durationSeconds.toFixed(3)}s`)
    console.info(`[INFO] merge:target_fps ${targetFps}`)

    const encodeArgs = mergeMode === 'copy'
      ? ['-c', 'copy']
      : [
          ...buildMergeVideoEncodeArgs(await resolvePreferredH264Encoder()),
          '-c:a',
          'aac',
          '-b:a',
          '192k',
        ]

    if (mergeMode === 'reencode') {
      const encoderName = encodeArgs[1] ?? 'unknown'
      console.info(`[INFO] merge:encoder selected=${encoderName}${encoderName === 'libx264' ? ' (CPU fallback)' : ' (GPU)'}`)
    } else {
      console.info('[INFO] merge:encoder stream copy (no re-encode)')
    }

    const ffmpegArgs = mergeMode === 'copy'
      ? [
          '-y',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          listPath ?? '',
          '-progress',
          'pipe:1',
          '-nostats',
          '-map',
          '0:v:0',
          '-map',
          '0:a?',
          ...encodeArgs,
          '-movflags',
          '+faststart',
          outputPath,
        ]
      : [
          '-y',
          ...inputPaths.flatMap((inputPath) => ['-i', inputPath]),
          '-filter_complex',
          buildMergeConcatFilterGraph(mediaInfos, targetFps),
          '-progress',
          'pipe:1',
          '-nostats',
          '-map',
          '[outv]',
          '-map',
          '[outa]',
          ...encodeArgs,
          '-shortest',
          '-movflags',
          '+faststart',
          outputPath,
        ]

    await runFfmpegWithProgress(ffmpegArgs, durationSeconds, onProgress, (progress) => {
      console.info(`[INFO] merge:progress ${progress.percent.toFixed(0)}%`)
    }, 'merge')

    console.info(`[INFO] merge:done ${outputPath}`)
    return { success: true, outputPath }
  } catch (error) {
    if (isTaskAbortedError(error)) {
      await cleanupAbortedOutput(outputPath)
      console.warn('[WARN] merge:aborted by user')
      return { success: false, aborted: true, error: '任务已中止' }
    }
    console.error(`[ERROR] merge:failed ${error instanceof Error ? error.message : '视频合并失败'}`)
    return {
      success: false,
      error: error instanceof Error ? error.message : '视频合并失败',
    }
  } finally {
    if (listPath) {
      await fs.rm(path.dirname(listPath), { recursive: true, force: true }).catch(() => null)
    }
  }
}

// 生成不覆盖原文件的剪切输出路径
async function resolveTrimOutputPath(
  inputPath: string,
  startTime: number,
  endTime: number,
  outputExtension?: string,
): Promise<string> {
  const parsedPath = path.parse(inputPath)
  const startLabel = Math.floor(startTime * 10).toString().padStart(4, '0')
  const endLabel = Math.floor(endTime * 10).toString().padStart(4, '0')
  const baseName = `${parsedPath.name}_cut_${startLabel}-${endLabel}`
  const extension = outputExtension ?? parsedPath.ext
  let outputPath = path.join(parsedPath.dir, `${baseName}${extension}`)
  let index = 1

  while (await fs.stat(outputPath).then(() => true).catch(() => false)) {
    outputPath = path.join(parsedPath.dir, `${baseName}_${index}${extension}`)
    index += 1
  }

  return outputPath
}

// 按起止时间剪切视频，快速模式流复制，精确模式重编码并推送进度
export async function trimVideo(
  payload: TrimVideoPayload,
  onProgress?: (progress: TrimVideoProgress) => void,
): Promise<TrimVideoResult> {
  const status = await checkFfmpeg()
  if (!status.ready) {
    return { success: false, error: status.error ?? 'FFmpeg 不可用，无法剪切视频' }
  }

  const inputStats = await fs.stat(payload.inputPath).catch(() => null)
  if (!inputStats?.isFile()) {
    return { success: false, error: '输入视频不存在' }
  }

  const startTime = Math.max(payload.startTime, 0)
  const endTime = Math.max(payload.endTime, 0)
  const clipDuration = endTime - startTime
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || clipDuration <= 0.1) {
    return { success: false, error: '剪切范围无效' }
  }

  const trimMode = payload.mode ?? 'fast'
  const outputPath = await resolveTrimOutputPath(
    payload.inputPath,
    startTime,
    endTime,
    trimMode === 'accurate' ? '.mp4' : undefined,
  )
  try {
    console.info(`[INFO] trim:start mode=${trimMode}`)
    console.info(`[INFO] trim:input ${payload.inputPath}`)
    console.info(`[INFO] trim:output ${outputPath}`)
    console.info(`[INFO] trim:range start=${startTime.toFixed(3)}s end=${endTime.toFixed(3)}s duration=${clipDuration.toFixed(3)}s`)

    if (trimMode === 'accurate') {
      console.info('[INFO] trim:encoder detecting available H.264 encoders')
      const videoEncoder = await resolvePreferredH264Encoder()
      console.info(`[INFO] trim:encoder selected=${videoEncoder}${videoEncoder === 'libx264' ? ' (CPU fallback)' : ' (GPU)'}`)
      const fastSeekStart = Math.max(startTime - ACCURATE_SEEK_BACKTRACK_SECONDS, 0)
      const preciseSeekOffset = startTime - fastSeekStart
      console.info(`[INFO] trim:seek fast=${fastSeekStart.toFixed(3)}s precise_offset=${preciseSeekOffset.toFixed(3)}s`)
      await runFfmpegWithProgress([
        '-y',
        '-ss',
        fastSeekStart.toFixed(3),
        '-progress',
        'pipe:1',
        '-nostats',
        '-i',
        payload.inputPath,
        '-ss',
        preciseSeekOffset.toFixed(3),
        '-t',
        clipDuration.toFixed(3),
        '-map',
        '0:v:0',
        '-map',
        '0:a?',
        ...buildAccurateVideoEncodeArgs(videoEncoder),
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        outputPath,
      ], clipDuration, onProgress, (progress) => {
        console.info(`[INFO] trim:progress ${progress.percent.toFixed(0)}%`)
      }, 'trim')
    } else {
      console.info('[INFO] trim:encoder stream copy (no re-encode)')
      await runFfmpeg([
        '-y',
        '-ss',
        startTime.toFixed(3),
        '-i',
        payload.inputPath,
        '-t',
        clipDuration.toFixed(3),
        '-c',
        'copy',
        '-avoid_negative_ts',
        'make_zero',
        outputPath,
      ], 'trim')
    }

    console.info(`[INFO] trim:done ${outputPath}`)
    return { success: true, outputPath }
  } catch (error) {
    if (isTaskAbortedError(error)) {
      await cleanupAbortedOutput(outputPath)
      console.warn('[WARN] trim:aborted by user')
      return { success: false, aborted: true, error: '任务已中止' }
    }
    console.error(`[ERROR] trim:failed ${error instanceof Error ? error.message : '视频剪切失败'}`)
    return {
      success: false,
      error: error instanceof Error ? error.message : '视频剪切失败',
    }
  }
}

// 对外暴露压缩任务中止接口
export function cancelCompressTask(): { success: boolean; error?: string } {
  return cancelRunningTask('compress')
}

// 对外暴露增强任务中止接口
export function cancelEnhanceTask(): { success: boolean; error?: string } {
  return cancelRunningTask('enhance')
}

// 对外暴露合并任务中止接口
export function cancelMergeTask(): { success: boolean; error?: string } {
  return cancelRunningTask('merge')
}

// 对外暴露视频匿化任务中止接口
export function cancelAnonymizeTask(): { success: boolean; error?: string } {
  return cancelRunningTask('anonymize')
}

// 对外暴露剪切任务中止接口
export function cancelTrimTask(): { success: boolean; error?: string } {
  return cancelRunningTask('trim')
}
