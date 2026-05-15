// 画质增强预览面板：复用结果预览外壳，提供非 AI 超分增强预设、执行与进度展示
import { useEffect, useMemo, useState } from 'react'
import { RotateCcw, type LucideIcon } from 'lucide-react'
import ResultPreviewShell from './ResultPreviewShell'
import ProgressBar from './ProgressBar'
import AbortTaskButton from './AbortTaskButton'

interface EnhancePreviewPanelProps {
  selectedVideo: SelectedVideoItem | null
  icon: LucideIcon
}

const DENOISE_PRESETS: EnhanceDenoisePreset[] = ['off', 'light', 'medium', 'strong']
const SHARPEN_PRESETS: EnhanceSharpenPreset[] = ['off', 'light', 'medium', 'strong']
const SCALE_PRESETS: EnhanceScalePreset[] = ['source-lanczos', 'source-spline36', '720p-lanczos', '1080p-lanczos']
const ENCODER_PRESETS: EnhanceEncoderPreset[] = ['h264-fast', 'h264-balanced', 'h265-quality']

const DEFAULT_DENOISE_PRESET: EnhanceDenoisePreset = 'medium'
const DEFAULT_SHARPEN_PRESET: EnhanceSharpenPreset = 'strong'
const DEFAULT_SCALE_PRESET: EnhanceScalePreset = '1080p-lanczos'
const DEFAULT_ENCODER_PRESET: EnhanceEncoderPreset = 'h264-balanced'

// 循环切换预设，点击卡片时前进到下一档
function nextPreset<T extends string>(current: T, presets: readonly T[]): T {
  const index = presets.indexOf(current)
  if (index < 0) return presets[0]
  return presets[(index + 1) % presets.length]
}

export default function EnhancePreviewPanel({ selectedVideo, icon }: EnhancePreviewPanelProps) {
  const [denoisePreset, setDenoisePreset] = useState<EnhanceDenoisePreset>(DEFAULT_DENOISE_PRESET)
  const [sharpenPreset, setSharpenPreset] = useState<EnhanceSharpenPreset>(DEFAULT_SHARPEN_PRESET)
  const [scalePreset, setScalePreset] = useState<EnhanceScalePreset>(DEFAULT_SCALE_PRESET)
  const [encoderPreset, setEncoderPreset] = useState<EnhanceEncoderPreset>(DEFAULT_ENCODER_PRESET)
  const [enhancing, setEnhancing] = useState(false)
  const [enhanceProgress, setEnhanceProgress] = useState(0)
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const selectedVideoKey = selectedVideo?.filePath ?? selectedVideo?.playbackUrl

  // 切换视频后恢复默认预设与状态
  useEffect(() => {
    setDenoisePreset(DEFAULT_DENOISE_PRESET)
    setSharpenPreset(DEFAULT_SHARPEN_PRESET)
    setScalePreset(DEFAULT_SCALE_PRESET)
    setEncoderPreset(DEFAULT_ENCODER_PRESET)
    setEnhancing(false)
    setEnhanceProgress(0)
    setResultPath(null)
    setError(null)
  }, [selectedVideoKey])

  // 订阅主进程推送的增强进度
  useEffect(() => {
    if (!window.electronAPI?.onEnhanceProgress) return

    return window.electronAPI.onEnhanceProgress((progress) => {
      setEnhanceProgress(progress.percent)
    })
  }, [])

  // 执行非 AI 画质增强任务
  const handleEnhance = async () => {
    if (!window.electronAPI?.enhanceVideo || !selectedVideo?.filePath || enhancing) return

    setEnhancing(true)
    setEnhanceProgress(0)
    setResultPath(null)
    setError(null)
    try {
      const result = await window.electronAPI.enhanceVideo({
        inputPath: selectedVideo.filePath,
        denoisePreset,
        sharpenPreset,
        scalePreset,
        encoderPreset,
      })

      if (result.success) {
        setResultPath(result.outputPath ?? null)
      } else if (result.aborted) {
        setError('任务已中止')
      } else {
        setError(result.error ?? '画质增强失败')
      }
    } finally {
      setEnhancing(false)
    }
  }

  // 中止当前增强任务
  const handleAbortEnhance = async () => {
    if (!window.electronAPI?.cancelEnhanceTask || !enhancing) return
    const result = await window.electronAPI.cancelEnhanceTask()
    if (!result.success) {
      setError(result.error ?? '中止增强失败')
      return
    }
    setError('任务已中止')
    setEnhancing(false)
  }

  // 一键恢复四张预设卡片到默认值
  const resetAllPresets = () => {
    setDenoisePreset(DEFAULT_DENOISE_PRESET)
    setSharpenPreset(DEFAULT_SHARPEN_PRESET)
    setScalePreset(DEFAULT_SCALE_PRESET)
    setEncoderPreset(DEFAULT_ENCODER_PRESET)
  }

  const canEnhance = Boolean(selectedVideo?.filePath && !enhancing)

  const presetLabels = useMemo(() => ({
    denoise: {
      off: '关闭',
      light: '轻度',
      medium: '中度',
      strong: '强力',
    } satisfies Record<EnhanceDenoisePreset, string>,
    sharpen: {
      off: '关闭',
      light: '轻度',
      medium: '中度',
      strong: '强力',
    } satisfies Record<EnhanceSharpenPreset, string>,
    scale: {
      'source-lanczos': '原分辨率 · Lanczos',
      'source-spline36': '原分辨率 · Spline',
      '720p-lanczos': '720p · Lanczos',
      '1080p-lanczos': '1080p · Lanczos',
    } satisfies Record<EnhanceScalePreset, string>,
    encoder: {
      'h264-fast': 'H.264 快速',
      'h264-balanced': 'H.264 平衡',
      'h265-quality': 'H.265 质量',
    } satisfies Record<EnhanceEncoderPreset, string>,
  }), [])

  // 构建可点击切换并带重置按钮的预设卡片
  const presetCard = (
    title: string,
    speedImpactLabel: string,
    valueLabel: string,
    onCycle: () => void,
    onReset: () => void,
    disabled: boolean,
  ) => (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      onClick={() => {
        if (disabled) return
        onCycle()
      }}
      onKeyDown={(event) => {
        if (disabled) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onCycle()
        }
      }}
      className={`rounded-lg bg-white px-3 py-3 text-left border border-transparent select-none transition-colors ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-klein-200'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-klein-300">
            {title}
            <span className="ml-1 text-klein-400">{speedImpactLabel}</span>
          </p>
          <p className="text-sm font-semibold text-klein-800">{valueLabel}</p>
        </div>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onReset()
          }}
          disabled={disabled}
          className="h-6 px-2 rounded-md border border-klein-100 bg-white text-klein-400 text-[11px] font-medium hover:text-klein-600 hover:border-klein-200 disabled:opacity-60 transition-colors"
          title="重置到默认预设"
        >
          重置
        </button>
      </div>
    </div>
  )

  const placeholderBlock = (
    <div className="rounded-xl border border-klein-100 bg-klein-50/70 px-4 py-4 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {presetCard(
          '去噪强度',
          '- 速度影响大',
          presetLabels.denoise[denoisePreset],
          () => setDenoisePreset((current) => nextPreset(current, DENOISE_PRESETS)),
          () => setDenoisePreset(DEFAULT_DENOISE_PRESET),
          enhancing,
        )}
        {presetCard(
          '锐化强度',
          '- 速度影响小',
          presetLabels.sharpen[sharpenPreset],
          () => setSharpenPreset((current) => nextPreset(current, SHARPEN_PRESETS)),
          () => setSharpenPreset(DEFAULT_SHARPEN_PRESET),
          enhancing,
        )}
        {presetCard(
          '重采样算法',
          '- 速度影响中',
          presetLabels.scale[scalePreset],
          () => setScalePreset((current) => nextPreset(current, SCALE_PRESETS)),
          () => setScalePreset(DEFAULT_SCALE_PRESET),
          enhancing,
        )}
        {presetCard(
          '输出编码',
          '- 速度影响大',
          presetLabels.encoder[encoderPreset],
          () => setEncoderPreset((current) => nextPreset(current, ENCODER_PRESETS)),
          () => setEncoderPreset(DEFAULT_ENCODER_PRESET),
          enhancing,
        )}
      </div>
      <p className="text-xs text-klein-400">
        卡片点击可切换到下一档/算法；右侧“重置”可恢复默认预设。
      </p>
    </div>
  )

  const progressBlock = enhancing ? (
    <ProgressBar value={enhanceProgress} label="增强进度" />
  ) : null

  const actionBlock = (
    <>
      <button
        type="button"
        onClick={handleEnhance}
        disabled={!canEnhance}
        className="h-10 px-5 bg-klein-500 text-white rounded-xl font-medium text-sm shadow-sm shadow-klein-500/20 hover:bg-klein-600 disabled:opacity-50 disabled:hover:bg-klein-500 transition-all duration-200 active:scale-[0.98]"
      >
        {enhancing ? '增强中...' : '开始增强'}
      </button>
      <AbortTaskButton
        visible={enhancing}
        onAbort={() => {
          void handleAbortEnhance()
        }}
      />
      <button
        type="button"
        onClick={resetAllPresets}
        disabled={!canEnhance}
        className="h-10 px-5 bg-white text-klein-500 rounded-xl font-medium text-sm hover:bg-klein-50 disabled:opacity-50 transition-all duration-200"
      >
        重置参数
      </button>
    </>
  )

  return (
    <ResultPreviewShell
      selectedVideo={selectedVideo}
      icon={icon}
      description="先使用传统增强链路（去噪、锐化、重采样）改善观感，AI 超分独立在单独功能项"
      placeholderBlock={placeholderBlock}
      actionBlock={actionBlock}
      progressBlock={progressBlock}
      resultMessage={resultPath ? `已输出：${resultPath}` : error ?? (selectedVideo?.filePath ? '已准备好增强参数，等待开始执行' : '请先选择一个视频文件')}
    />
  )
}
