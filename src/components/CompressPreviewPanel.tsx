// 视频压缩预览面板：复用结果预览外壳，并提供视频与音频输出码率修改条
import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { type LucideIcon } from 'lucide-react'
import ResultPreviewShell from './ResultPreviewShell'
import ProgressBar from './ProgressBar'
import AbortTaskButton from './AbortTaskButton'

interface CompressPreviewPanelProps {
  selectedVideo: SelectedVideoItem | null
  icon: LucideIcon
}

const MIN_BITRATE_KBPS = 1

export default function CompressPreviewPanel({ selectedVideo, icon }: CompressPreviewPanelProps) {
  const [targetBitrateKbps, setTargetBitrateKbps] = useState(0)
  const [targetAudioBitrateKbps, setTargetAudioBitrateKbps] = useState(0)
  const [compressing, setCompressing] = useState(false)
  const [compressProgress, setCompressProgress] = useState(0)
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sourceBitrateKbps = selectedVideo?.bitrateKbps ?? 0
  const sourceAudioBitrateKbps = selectedVideo?.audioBitrateKbps ?? 0
  const selectedVideoKey = selectedVideo?.filePath ?? selectedVideo?.playbackUrl
  const hasBitrate = sourceBitrateKbps > 0
  const hasAudioBitrate = sourceAudioBitrateKbps > 0
  const videoBitrateReduced = hasBitrate && targetBitrateKbps < sourceBitrateKbps
  const audioBitrateReduced = hasAudioBitrate && targetAudioBitrateKbps < sourceAudioBitrateKbps
  const canCompress = Boolean(selectedVideo?.filePath && hasBitrate && (videoBitrateReduced || audioBitrateReduced) && !compressing)

  // 切换视频或读取到源码率后，把两个修改器重置到最右侧的最大值
  useEffect(() => {
    setTargetBitrateKbps(sourceBitrateKbps)
    setTargetAudioBitrateKbps(sourceAudioBitrateKbps)
    setCompressing(false)
    setCompressProgress(0)
    setResultPath(null)
    setError(null)
  }, [selectedVideoKey, sourceBitrateKbps, sourceAudioBitrateKbps])

  // 接收主进程推送的压缩进度
  useEffect(() => {
    if (!window.electronAPI?.onCompressProgress) return

    return window.electronAPI.onCompressProgress((progress) => {
      setCompressProgress(progress.percent)
    })
  }, [])

  // 拖动视频修改器时更新目标输出码率，并保证不会超过当前视频码率
  const handleBitrateChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextBitrate = Number(event.target.value)
    if (!Number.isFinite(nextBitrate)) return

    setTargetBitrateKbps(Math.min(Math.max(nextBitrate, MIN_BITRATE_KBPS), sourceBitrateKbps))
  }

  // 拖动音频修改器时更新目标音频码率，并保证不会超过当前音频码率
  const handleAudioBitrateChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextBitrate = Number(event.target.value)
    if (!Number.isFinite(nextBitrate)) return

    setTargetAudioBitrateKbps(Math.min(Math.max(nextBitrate, MIN_BITRATE_KBPS), sourceAudioBitrateKbps))
  }

  // 把码率显示成适合界面的 Mbps / Kbps 文本
  const formatBitrate = (bitrateKbps: number) => {
    if (!Number.isFinite(bitrateKbps) || bitrateKbps <= 0) return '未读取'
    if (bitrateKbps >= 1000) return `${(bitrateKbps / 1000).toFixed(2)} Mbps`
    return `${Math.round(bitrateKbps)} Kbps`
  }

  const commandPreview = useMemo(() => {
    if (!selectedVideo?.filePath || !hasBitrate) return '等待选择可读取码率的视频'
    const targetBitrate = Math.round(targetBitrateKbps)
    const targetAudioBitrate = Math.round(targetAudioBitrateKbps)
    const bufferSize = Math.max(targetBitrate * 2, targetBitrate + 1)
    const audioArgs = hasAudioBitrate ? `-c:a aac -b:a ${targetAudioBitrate}k` : '-c:a copy'
    return `ffmpeg -i 输入视频 -progress pipe:1 -nostats -map 0:v:0 -map 0:a? -c:v libx264 -preset veryfast -b:v ${targetBitrate}k -maxrate ${targetBitrate}k -bufsize ${bufferSize}k ${audioArgs} -movflags +faststart 输出.mp4`
  }, [hasAudioBitrate, hasBitrate, selectedVideo?.filePath, targetAudioBitrateKbps, targetBitrateKbps])

  // 调用主进程执行视频压缩
  const handleCompressVideo = async () => {
    if (!window.electronAPI?.compressVideo || !selectedVideo?.filePath || !canCompress) return

    setCompressing(true)
    setCompressProgress(0)
    setResultPath(null)
    setError(null)
    try {
      const result = await window.electronAPI.compressVideo({
        inputPath: selectedVideo.filePath,
        targetBitrateKbps,
        targetAudioBitrateKbps: hasAudioBitrate ? targetAudioBitrateKbps : undefined,
        sourceBitrateKbps,
        sourceAudioBitrateKbps: hasAudioBitrate ? sourceAudioBitrateKbps : undefined,
      })

      if (result.success) {
        setResultPath(result.outputPath ?? null)
      } else if (result.aborted) {
        setError('任务已中止')
      } else {
        setError(result.error ?? '视频压缩失败')
      }
    } finally {
      setCompressing(false)
    }
  }

  // 中止当前压缩任务
  const handleAbortCompress = async () => {
    if (!window.electronAPI?.cancelCompressTask || !compressing) return
    const result = await window.electronAPI.cancelCompressTask()
    if (!result.success) {
      setError(result.error ?? '中止压缩失败')
      return
    }
    setError('任务已中止')
    setCompressing(false)
  }

  // 复用码率条结构，视频和音频只替换数值与标签
  const renderBitrateSlider = (
    label: string,
    description: string,
    sourceBitrate: number,
    targetBitrate: number,
    onChange: (event: ChangeEvent<HTMLInputElement>) => void,
  ) => {
    const hasSourceBitrate = sourceBitrate > 0
    const sliderPercent = hasSourceBitrate
      ? ((targetBitrate - MIN_BITRATE_KBPS) / Math.max(sourceBitrate - MIN_BITRATE_KBPS, 1)) * 100
      : 0
    const normalizedSliderPercent = Math.min(Math.max(sliderPercent, 0), 100)

    return (
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-klein-900">{label}</p>
            <p className="text-xs text-klein-400">{description}</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold text-klein-700 tabular-nums">
              {formatBitrate(targetBitrate)}
            </p>
            <p className="text-[11px] text-klein-300 tabular-nums">
              最大 {formatBitrate(sourceBitrate)}
            </p>
          </div>
        </div>

        <div className={`relative h-9 ${hasSourceBitrate ? 'cursor-ew-resize' : 'cursor-not-allowed opacity-60'}`}>
          <div className="absolute left-0 right-0 top-1/2 h-3 -translate-y-1/2 rounded-full border border-klein-100 bg-white overflow-hidden">
            <div
              className="h-full rounded-full bg-klein-500"
              style={{ width: `${normalizedSliderPercent}%` }}
            />
          </div>
          <div
            className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-klein-500 shadow-sm shadow-klein-500/30"
            style={{ left: `${normalizedSliderPercent}%` }}
          />
          <input
            type="range"
            min={MIN_BITRATE_KBPS}
            max={Math.max(sourceBitrate, MIN_BITRATE_KBPS)}
            step={1}
            value={hasSourceBitrate ? targetBitrate : MIN_BITRATE_KBPS}
            onChange={onChange}
            disabled={!hasSourceBitrate || compressing}
            aria-label={label}
            className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0 disabled:cursor-not-allowed"
          />
        </div>
      </div>
    )
  }

  const bitrateBlock = (
    <div className="rounded-xl border border-klein-100 bg-klein-50/70 px-4 py-4 space-y-5">
      {renderBitrateSlider(
        '视频码率',
        '控制画面压缩强度，最大值来自当前视频整体码率',
        sourceBitrateKbps,
        targetBitrateKbps,
        handleBitrateChange,
      )}
      {renderBitrateSlider(
        '音频码率',
        '控制声音压缩强度，最大值来自当前音频流码率',
        sourceAudioBitrateKbps,
        targetAudioBitrateKbps,
        handleAudioBitrateChange,
      )}

      <div className="grid grid-cols-[1fr_1fr_1.5fr] gap-3 text-xs">
        <div className="rounded-lg bg-white px-3 py-2">
          <p className="text-klein-300">源视频 / 音频</p>
          <p className="font-semibold text-klein-800 tabular-nums">{formatBitrate(sourceBitrateKbps)}</p>
          <p className="text-[11px] font-medium text-klein-500 tabular-nums">{formatBitrate(sourceAudioBitrateKbps)}</p>
        </div>
        <div className="rounded-lg bg-white px-3 py-2">
          <p className="text-klein-300">目标视频 / 音频</p>
          <p className="font-semibold text-klein-800 tabular-nums">{formatBitrate(targetBitrateKbps)}</p>
          <p className="text-[11px] font-medium text-klein-500 tabular-nums">{formatBitrate(targetAudioBitrateKbps)}</p>
        </div>
        <div className="rounded-lg bg-white px-3 py-2 min-w-0">
          <p className="text-klein-300">命令</p>
          <p className="font-medium text-klein-700 truncate" title={commandPreview}>{commandPreview}</p>
        </div>
      </div>
    </div>
  )

  const progressBlock = compressing ? (
    <ProgressBar value={compressProgress} label="压缩进度" />
  ) : null

  const actionBlock = (
    <>
      <button
        type="button"
        onClick={handleCompressVideo}
        disabled={!canCompress}
        title={hasBitrate ? '至少需要降低视频码率或音频码率' : '等待读取视频码率'}
        className="h-10 px-5 bg-klein-500 text-white rounded-xl font-medium text-sm shadow-sm shadow-klein-500/20 hover:bg-klein-600 disabled:opacity-50 disabled:hover:bg-klein-500 transition-all duration-200 active:scale-[0.98]"
      >
        {compressing ? '压缩中...' : '开始压缩'}
      </button>
      <AbortTaskButton
        visible={compressing}
        onAbort={() => {
          void handleAbortCompress()
        }}
      />
      <button
        type="button"
        onClick={() => {
          setTargetBitrateKbps(sourceBitrateKbps)
          setTargetAudioBitrateKbps(sourceAudioBitrateKbps)
        }}
        disabled={!hasBitrate || compressing}
        className="h-10 px-5 bg-white text-klein-500 rounded-xl font-medium text-sm hover:bg-klein-50 disabled:opacity-50 transition-all duration-200"
      >
        重置码率
      </button>
    </>
  )

  return (
    <ResultPreviewShell
      selectedVideo={selectedVideo}
      icon={icon}
      description="拖动视频和音频码率修改器，设置不高于源素材的输出码率"
      placeholderBlock={bitrateBlock}
      actionBlock={actionBlock}
      progressBlock={progressBlock}
      resultMessage={resultPath ? `已输出：${resultPath}` : error ?? selectedVideo?.mediaProbeError ?? '至少降低视频码率或音频码率后才能开始压缩'}
    />
  )
}
