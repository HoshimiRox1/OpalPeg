// 视频剪切预览面板：在当前视频下方提供片段范围选择、实时预览和剪切执行入口
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { Scissors } from 'lucide-react'
import VideoPlayer from './VideoPlayer'
import ProgressBar from './ProgressBar'
import AbortTaskButton from './AbortTaskButton'

interface TrimPreviewPanelProps {
  selectedVideo: SelectedVideoItem | null
}

interface TrimState {
  start: number
  end: number
}

interface TimeCardDragState {
  field: 'start' | 'end'
  startX: number
  startValue: number
  endValue: number
  active: boolean
}

export default function TrimPreviewPanel({ selectedVideo }: TrimPreviewPanelProps) {
  const longPressTimerRef = useRef<number | null>(null)
  const timeCardDragRef = useRef<TimeCardDragState | null>(null)
  const [duration, setDuration] = useState(0)
  const [trimState, setTrimState] = useState<TrimState>({ start: 0, end: 0 })
  const [trimming, setTrimming] = useState(false)
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [startInput, setStartInput] = useState('00:00.0')
  const [endInput, setEndInput] = useState('00:00.0')
  const [trimMode, setTrimMode] = useState<'fast' | 'accurate' | null>(null)
  const [trimProgress, setTrimProgress] = useState(0)
  const [trimStage, setTrimStage] = useState<'idle' | 'preparing' | 'encoding'>('idle')
  const [draggingTimeField, setDraggingTimeField] = useState<'start' | 'end' | null>(null)

  const selectedVideoKey = selectedVideo?.filePath ?? selectedVideo?.playbackUrl
  const canTrim = Boolean(selectedVideo?.filePath && trimState.end > trimState.start)
  const clipDuration = Math.max(trimState.end - trimState.start, 0)

  // 切换视频时重置剪切状态
  useEffect(() => {
    setDuration(0)
    setTrimState({ start: 0, end: 0 })
    setResultPath(null)
    setError(null)
    setTrimMode(null)
    setTrimProgress(0)
    setTrimStage('idle')
  }, [selectedVideoKey])

  // 接收主进程推送的精确剪切进度
  useEffect(() => {
    if (!window.electronAPI?.onTrimProgress) return

    return window.electronAPI.onTrimProgress((progress) => {
      setTrimStage('encoding')
      setTrimProgress(progress.percent)
    })
  }, [])

  // 卸载时清理长按计时器和拖动监听
  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current)
      window.removeEventListener('pointermove', handleTimeCardPointerMove)
      window.removeEventListener('pointerup', handleTimeCardPointerUp)
    }
  }, [])

  // 剪切范围变化后同步输入框显示
  useEffect(() => {
    setStartInput(formatTime(trimState.start))
    setEndInput(formatTime(trimState.end || duration))
  }, [duration, trimState.end, trimState.start])

  // 视频元数据读取后初始化剪切终点
  const handleDurationChange = (nextDuration: number) => {
    setDuration(nextDuration)
    setTrimState((current) => ({
      start: Math.min(current.start, nextDuration),
      end: current.end > 0 ? Math.min(current.end, nextDuration) : nextDuration,
    }))
  }

  // 将秒数格式化为面板时间
  const formatTime = (seconds: number) => {
    if (!Number.isFinite(seconds)) return '00:00.0'

    const minutes = Math.floor(seconds / 60)
    const remainSeconds = seconds % 60
    return `${String(minutes).padStart(2, '0')}:${remainSeconds.toFixed(1).padStart(4, '0')}`
  }

  // 解析用户输入的秒数或 mm:ss.s 时间格式
  const parseTimeInput = (value: string) => {
    const trimmedValue = value.trim()
    if (!trimmedValue) return null

    if (!trimmedValue.includes(':')) {
      const seconds = Number(trimmedValue)
      return Number.isFinite(seconds) ? seconds : null
    }

    const parts = trimmedValue.split(':').map((part) => Number(part))
    if (parts.some((part) => !Number.isFinite(part))) return null
    if (parts.length === 2) return parts[0] * 60 + parts[1]
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
    return null
  }

  // 输入框提交后更新剪切范围，并让修改器跳转到对应时间
  const commitTimeInput = (field: 'start' | 'end', value: string) => {
    const parsedTime = parseTimeInput(value)
    if (parsedTime === null || duration <= 0) {
      setStartInput(formatTime(trimState.start))
      setEndInput(formatTime(trimState.end || duration))
      return
    }

    const normalizedTime = Math.min(Math.max(parsedTime, 0), duration)
    if (field === 'start') {
      setTrimState((current) => ({
        start: Math.min(normalizedTime, (current.end || duration) - 0.1),
        end: current.end || duration,
      }))
      return
    }

    setTrimState((current) => ({
      start: current.start,
      end: Math.max(normalizedTime, current.start + 0.1),
    }))
  }

  // 根据拖动距离调整起点或终点
  const handleTimeCardPointerMove = (event: PointerEvent) => {
    const dragState = timeCardDragRef.current
    if (!dragState?.active || duration <= 0) return

    const deltaSeconds = (event.clientX - dragState.startX) * 0.05
    if (dragState.field === 'start') {
      const nextStart = Math.min(Math.max(dragState.startValue + deltaSeconds, 0), dragState.endValue - 0.1)
      setTrimState({ start: nextStart, end: dragState.endValue })
      return
    }

    const nextEnd = Math.min(Math.max(dragState.endValue + deltaSeconds, dragState.startValue + 0.1), duration)
    setTrimState({ start: dragState.startValue, end: nextEnd })
  }

  // 结束卡片拖动
  const handleTimeCardPointerUp = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }

    timeCardDragRef.current = null
    setDraggingTimeField(null)
    window.removeEventListener('pointermove', handleTimeCardPointerMove)
    window.removeEventListener('pointerup', handleTimeCardPointerUp)
  }

  // 长按时间卡片后允许横向拖动调整时间
  const handleTimeCardPointerDown = (field: 'start' | 'end', event: ReactPointerEvent<HTMLDivElement>) => {
    if (duration <= 0 || trimming) return

    timeCardDragRef.current = {
      field,
      startX: event.clientX,
      startValue: trimState.start,
      endValue: trimState.end || duration,
      active: false,
    }

    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = window.setTimeout(() => {
      if (!timeCardDragRef.current) return

      timeCardDragRef.current.active = true
      setDraggingTimeField(field)
    }, 260)

    window.addEventListener('pointermove', handleTimeCardPointerMove)
    window.addEventListener('pointerup', handleTimeCardPointerUp)
  }

  // 回车提交输入
  const handleInputKeyDown = (field: 'start' | 'end', event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.currentTarget.blur()
    commitTimeInput(field, event.currentTarget.value)
  }

  // 失焦提交输入
  const handleInputBlur = (field: 'start' | 'end', event: FocusEvent<HTMLInputElement>) => {
    commitTimeInput(field, event.currentTarget.value)
  }

  // 编辑时间输入框
  const handleInputChange = (field: 'start' | 'end', event: ChangeEvent<HTMLInputElement>) => {
    if (field === 'start') {
      setStartInput(event.target.value)
      return
    }

    setEndInput(event.target.value)
  }

  const fastCommandPreview = useMemo(() => {
    if (!selectedVideo?.filePath || !canTrim) return '等待选择剪切范围'
    return `ffmpeg -ss ${trimState.start.toFixed(2)} -i 输入视频 -t ${clipDuration.toFixed(2)} -c copy 输出视频`
  }, [canTrim, clipDuration, selectedVideo?.filePath, trimState.start])

  const accurateCommandPreview = useMemo(() => {
    if (!selectedVideo?.filePath || !canTrim) return '等待选择剪切范围'
    return `ffmpeg -i 输入视频 -ss ${trimState.start.toFixed(2)} -t ${clipDuration.toFixed(2)} -c:v GPU优先 -c:a aac 输出.mp4`
  }, [canTrim, clipDuration, selectedVideo?.filePath, trimState.start])

  // 调用主进程执行剪切任务
  const handleTrimVideo = async (mode: 'fast' | 'accurate') => {
    if (!window.electronAPI?.trimVideo || !selectedVideo?.filePath || !canTrim || trimming) return

    setTrimming(true)
    setTrimMode(mode)
    setTrimProgress(mode === 'accurate' ? 0 : 100)
    setTrimStage(mode === 'accurate' ? 'preparing' : 'idle')
    setResultPath(null)
    setError(null)
    try {
      const result = await window.electronAPI.trimVideo({
        inputPath: selectedVideo.filePath,
        startTime: trimState.start,
        endTime: trimState.end,
        mode,
      })

      if (result.success) {
        setResultPath(result.outputPath ?? null)
      } else if (result.aborted) {
        setError('任务已中止')
      } else {
        setError(result.error ?? '视频剪切失败')
      }
    } finally {
      setTrimming(false)
      setTrimMode(null)
      setTrimStage('idle')
    }
  }

  // 中止当前剪切任务
  const handleAbortTrim = async () => {
    if (!window.electronAPI?.cancelTrimTask || !trimming) return
    const result = await window.electronAPI.cancelTrimTask()
    if (!result.success) {
      setError(result.error ?? '中止剪切失败')
      return
    }
    setError('任务已中止')
    setTrimming(false)
    setTrimMode(null)
    setTrimStage('idle')
  }

  // 带悬浮说明的执行按钮
  const renderActionButton = (
    mode: 'fast' | 'accurate',
    label: string,
    description: string,
    className: string,
  ) => (
    <div className="relative group">
      <button
        type="button"
        onClick={() => handleTrimVideo(mode)}
        disabled={!canTrim || trimming}
        className={className}
      >
        {trimming && trimMode === mode ? '处理中...' : label}
      </button>
      <div className="absolute bottom-full left-1/2 z-30 mb-2 w-64 -translate-x-1/2 rounded-lg bg-klein-950 px-3 py-2 text-xs leading-5 text-white opacity-0 shadow-lg pointer-events-none transition-opacity group-hover:opacity-100">
        {description}
      </div>
    </div>
  )

  return (
    <div className="bg-white rounded-xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-klein-50 text-klein-500 flex items-center justify-center">
            <Scissors size={16} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-klein-900">结果预览</h3>
            <p className="text-xs text-klein-400">拖动进度条两端白色圆点选择保留片段</p>
          </div>
        </div>
        <div className="text-right text-xs text-klein-400 tabular-nums">
          <p>{formatTime(trimState.start)} - {formatTime(trimState.end || duration)}</p>
          <p>片段 {formatTime(clipDuration)}</p>
        </div>
      </div>

      {selectedVideo?.playbackUrl ? (
        <VideoPlayer
          playbackUrl={selectedVideo.playbackUrl}
          trimRange={{ start: trimState.start, end: trimState.end || duration }}
          onTrimRangeChange={setTrimState}
          onDurationChange={handleDurationChange}
        />
      ) : (
        <div className="aspect-video rounded-xl bg-klein-50 border border-klein-100 flex items-center justify-center text-sm text-klein-400">
          选择视频后显示剪切预览
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <div
          onPointerDown={(event) => handleTimeCardPointerDown('start', event)}
          className={`rounded-lg bg-klein-50 px-3 py-2 select-none cursor-ew-resize transition-colors
            ${draggingTimeField === 'start' ? 'bg-klein-100' : ''}`}
          title="长按后左右拖动可调整起点"
        >
          <p className="text-[11px] text-klein-400">起点</p>
          <input
            value={startInput}
            onChange={(event) => handleInputChange('start', event)}
            onBlur={(event) => handleInputBlur('start', event)}
            onKeyDown={(event) => handleInputKeyDown('start', event)}
            onPointerDown={(event) => event.stopPropagation()}
            disabled={duration <= 0}
            className="w-full bg-transparent text-sm font-semibold text-klein-800 tabular-nums outline-none disabled:opacity-60"
            title="支持秒数或 mm:ss.s"
          />
        </div>
        <div
          onPointerDown={(event) => handleTimeCardPointerDown('end', event)}
          className={`rounded-lg bg-klein-50 px-3 py-2 select-none cursor-ew-resize transition-colors
            ${draggingTimeField === 'end' ? 'bg-klein-100' : ''}`}
          title="长按后左右拖动可调整终点"
        >
          <p className="text-[11px] text-klein-400">终点</p>
          <input
            value={endInput}
            onChange={(event) => handleInputChange('end', event)}
            onBlur={(event) => handleInputBlur('end', event)}
            onKeyDown={(event) => handleInputKeyDown('end', event)}
            onPointerDown={(event) => event.stopPropagation()}
            disabled={duration <= 0}
            className="w-full bg-transparent text-sm font-semibold text-klein-800 tabular-nums outline-none disabled:opacity-60"
            title="支持秒数或 mm:ss.s"
          />
        </div>
        <div className="rounded-lg bg-klein-50 px-3 py-2">
          <p className="text-[11px] text-klein-400">命令</p>
          <p
            className="text-xs font-medium text-klein-700 truncate"
            title={trimMode === 'accurate' ? accurateCommandPreview : fastCommandPreview}
          >
            {trimMode === 'accurate' ? accurateCommandPreview : fastCommandPreview}
          </p>
        </div>
      </div>

      {trimMode === 'accurate' && (
        <ProgressBar
          value={trimProgress}
          label={trimStage === 'preparing' ? '准备编码' : '精确剪切进度'}
          status={trimStage === 'preparing' ? '准备中' : undefined}
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        {renderActionButton(
          'fast',
          '快速剪切',
          '不重编码，速度最快，适合快速截片段；但起点可能受关键帧影响，可能比输入时间略早。',
          'h-10 px-5 bg-white text-klein-500 border border-klein-100 rounded-xl font-medium text-sm hover:bg-klein-50 disabled:opacity-50 transition-all duration-200 active:scale-[0.98]',
        )}
        {renderActionButton(
          'accurate',
          '精确剪切',
          'GPU 优先重编码，起点更贴近你输入的时间；如果当前 FFmpeg 没有可用 GPU 编码器，才回退 CPU。',
          'h-10 px-5 bg-klein-500 text-white rounded-xl font-medium text-sm shadow-sm shadow-klein-500/20 hover:bg-klein-600 disabled:opacity-50 disabled:hover:bg-klein-500 transition-all duration-200 active:scale-[0.98]',
        )}
        <AbortTaskButton
          visible={trimming}
          onAbort={() => {
            void handleAbortTrim()
          }}
        />
        <button
          type="button"
          onClick={() => {
            setTrimState({ start: 0, end: duration })
            setResultPath(null)
            setError(null)
            setTrimProgress(0)
            setTrimMode(null)
            setTrimStage('idle')
          }}
          className="h-10 px-5 bg-white text-klein-500 rounded-xl font-medium text-sm hover:bg-klein-50 transition-all duration-200"
        >
          重置范围
        </button>
      </div>
      <p className={`text-xs truncate ${error ? 'text-red-500' : 'text-klein-300'}`} title={resultPath ?? error ?? undefined}>
        {resultPath ? `已输出：${resultPath}` : error ?? '快速优先速度，精确优先时间点'}
      </p>
    </div>
  )
}
