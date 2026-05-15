// 视频播放器：封装播放、跳转、音量、全屏和可选剪切范围拖拽控制
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { Expand, FastForward, Minimize2, Pause, Play, Rewind, Volume2, VolumeX } from 'lucide-react'

interface TrimRange {
  start: number
  end: number
}

interface VideoPlayerProps {
  playbackUrl?: string
  draggingOverlay?: boolean
  overlayText?: string
  trimRange?: TrimRange
  onTrimRangeChange?: (range: TrimRange) => void
  onDurationChange?: (duration: number) => void
  onCurrentTimeChange?: (currentTime: number) => void
}

export interface VideoPlayerHandle {
  seekTo: (timeSeconds: number, shouldPlay?: boolean) => void
  pause: () => void
  focus: () => void
}

const VideoPlayer = forwardRef<VideoPlayerHandle, VideoPlayerProps>(function VideoPlayer({
  playbackUrl,
  draggingOverlay = false,
  overlayText = '松开即可添加到待处理列表',
  trimRange,
  onTrimRangeChange,
  onDurationChange,
  onCurrentTimeChange,
}, ref) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const playerRef = useRef<HTMLDivElement | null>(null)
  const progressRef = useRef<HTMLDivElement | null>(null)
  const controlsTimerRef = useRef<number | null>(null)
  const volumeTimerRef = useRef<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(0.8)
  const [lastAudibleVolume, setLastAudibleVolume] = useState(0.8)
  const [controlsVisible, setControlsVisible] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [keyboardVolumeVisible, setKeyboardVolumeVisible] = useState(false)
  const [draggingHandle, setDraggingHandle] = useState<'start' | 'end' | null>(null)

  const trimStart = trimRange?.start ?? 0
  const trimEnd = trimRange?.end && trimRange.end > 0 ? trimRange.end : duration
  const hasTrimRange = Boolean(trimRange && onTrimRangeChange)
  const previousTrimStartRef = useRef(trimStart)

  // 当前视频切换时重置播放器显示状态
  useEffect(() => {
    setPlaying(false)
    setCurrentTime(0)
    setDuration(0)
    setControlsVisible(false)
    onCurrentTimeChange?.(0)
  }, [playbackUrl])

  // 组件卸载时清理自动隐藏计时器
  useEffect(() => {
    return () => {
      if (controlsTimerRef.current) window.clearTimeout(controlsTimerRef.current)
      if (volumeTimerRef.current) window.clearTimeout(volumeTimerRef.current)
    }
  }, [])

  // 点击播放器外部区域时隐藏控制栏
  useEffect(() => {
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (!playerRef.current || playerRef.current.contains(event.target as Node)) return
      setControlsVisible(false)
    }

    window.addEventListener('pointerdown', handleOutsidePointerDown)
    return () => window.removeEventListener('pointerdown', handleOutsidePointerDown)
  }, [])

  // 同步浏览器全屏状态，包含 Esc 退出的情况
  useEffect(() => {
    const handleFullscreenChange = () => {
      setFullscreen(document.fullscreenElement === playerRef.current)
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // 将音量滑条状态同步到当前 video 元素
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume
      videoRef.current.muted = volume === 0
    }
  }, [volume, playbackUrl])

  // 剪切范围变化时限制播放点；暂停状态下起点变化会同步播放头
  useEffect(() => {
    if (!hasTrimRange || !videoRef.current || duration <= 0) return

    const video = videoRef.current
    const startChanged = previousTrimStartRef.current !== trimStart
    previousTrimStartRef.current = trimStart

    if (startChanged && video.paused) {
      video.currentTime = trimStart
      setCurrentTime(trimStart)
      onCurrentTimeChange?.(trimStart)
      return
    }

    if (video.currentTime < trimStart || video.currentTime > trimEnd) {
      video.currentTime = trimStart
      setCurrentTime(trimStart)
      onCurrentTimeChange?.(trimStart)
    }
  }, [duration, hasTrimRange, trimEnd, trimStart])

  // 拖动剪切手柄时持续换算时间点
  useEffect(() => {
    if (!draggingHandle || !progressRef.current || !trimRange || !onTrimRangeChange) return

    const handlePointerMove = (event: PointerEvent) => {
      const rect = progressRef.current?.getBoundingClientRect()
      if (!rect || duration <= 0) return

      const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1)
      const nextTime = Number((ratio * duration).toFixed(2))
      if (draggingHandle === 'start') {
        const nextStart = Math.min(nextTime, trimEnd - 0.1)
        onTrimRangeChange({ start: Math.max(0, nextStart), end: trimEnd })
        if (videoRef.current?.paused && videoRef.current.currentTime < nextStart) {
          videoRef.current.currentTime = nextStart
        }
      } else {
        const nextEnd = Math.max(nextTime, trimStart + 0.1)
        onTrimRangeChange({ start: trimStart, end: Math.min(duration, nextEnd) })
        if (videoRef.current && videoRef.current.currentTime > nextEnd) {
          videoRef.current.currentTime = nextEnd
        }
      }
    }

    const handlePointerUp = () => setDraggingHandle(null)

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [draggingHandle, duration, onTrimRangeChange, trimEnd, trimRange, trimStart])

  // 显示控制栏，并在 1.5 秒无操作后自动隐藏
  const revealControls = () => {
    setControlsVisible(true)
    if (controlsTimerRef.current) window.clearTimeout(controlsTimerRef.current)

    controlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false)
      controlsTimerRef.current = null
    }, 1500)
  }

  // 通过快捷键调音量时短暂浮现音量条
  const revealVolumeControl = () => {
    setKeyboardVolumeVisible(true)
    if (volumeTimerRef.current) window.clearTimeout(volumeTimerRef.current)

    volumeTimerRef.current = window.setTimeout(() => {
      setKeyboardVolumeVisible(false)
      volumeTimerRef.current = null
    }, 1500)
  }

  // 切换当前视频播放状态
  const toggleVideoPlayback = async () => {
    const video = videoRef.current
    if (!video) return

    if (hasTrimRange && (video.currentTime < trimStart || video.currentTime >= trimEnd)) {
      video.currentTime = trimStart
    }

    if (video.paused) {
      await video.play()
    } else {
      video.pause()
    }
  }

  // 播放或暂停当前视频
  const togglePlayback = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    revealControls()
    await toggleVideoPlayback()
  }

  // 按秒数前进或后退
  const seekBy = (seconds: number) => {
    revealControls()
    const video = videoRef.current
    if (!video) return

    const minTime = hasTrimRange ? trimStart : 0
    const maxTime = hasTrimRange ? trimEnd : duration || video.duration || 0
    video.currentTime = Math.min(Math.max(video.currentTime + seconds, minTime), maxTime)
  }

  // 跳转到指定时间点，可用于笔记时间戳回放
  const seekTo = (timeSeconds: number, shouldPlay = false) => {
    revealControls()
    const video = videoRef.current
    if (!video) return

    const minTime = hasTrimRange ? trimStart : 0
    const maxTime = hasTrimRange ? trimEnd : duration || video.duration || timeSeconds
    const nextTime = Math.min(Math.max(timeSeconds, minTime), maxTime)
    video.currentTime = nextTime
    setCurrentTime(nextTime)
    onCurrentTimeChange?.(nextTime)

    if (shouldPlay) {
      void video.play().catch(() => undefined)
    }
  }

  // 暂停当前视频，供外部快捷键场景复用
  const pause = () => {
    revealControls()
    videoRef.current?.pause()
  }

  // 让外部交互可以把焦点还给播放器容器
  const focus = () => {
    playerRef.current?.focus()
    revealControls()
  }

  useImperativeHandle(ref, () => ({
    seekTo,
    pause,
    focus,
  }), [duration, hasTrimRange, onCurrentTimeChange, trimEnd, trimStart])

  // 拖动进度条时同步视频播放位置
  const handleSeek = (event: ChangeEvent<HTMLInputElement>) => {
    revealControls()
    const video = videoRef.current
    const nextTime = Number(event.target.value)
    const clampedTime = hasTrimRange ? Math.min(Math.max(nextTime, trimStart), trimEnd) : nextTime
    setCurrentTime(clampedTime)
    onCurrentTimeChange?.(clampedTime)
    if (video) video.currentTime = clampedTime
  }

  // 拖动音量条时同步播放器音量
  const handleVolumeChange = (event: ChangeEvent<HTMLInputElement>) => {
    revealControls()
    const nextVolume = Number(event.target.value)
    setVolume(nextVolume)
    if (nextVolume > 0) setLastAudibleVolume(nextVolume)
  }

  // 按步长增加或减少音量
  const adjustVolumeBy = (delta: number) => {
    revealControls()
    revealVolumeControl()
    setVolume((currentVolume) => {
      const nextVolume = Math.min(Math.max(currentVolume + delta, 0), 1)
      if (nextVolume > 0) setLastAudibleVolume(nextVolume)
      return nextVolume
    })
  }

  // 播放器键盘映射：方向键跳转/调音量，空格播放暂停
  const handlePlayerKeyDown = async (event: KeyboardEvent<HTMLDivElement>) => {
    if (!playbackUrl) return

    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) {
      event.preventDefault()
      event.stopPropagation()
    }

    if (event.key === 'ArrowLeft') seekBy(-5)
    if (event.key === 'ArrowRight') seekBy(5)
    if (event.key === 'ArrowUp') adjustVolumeBy(0.05)
    if (event.key === 'ArrowDown') adjustVolumeBy(-0.05)
    if (event.key === ' ') {
      revealControls()
      await toggleVideoPlayback()
    }
  }

  // 点击音量按钮时一键静音或恢复上次有效音量
  const toggleMute = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    revealControls()
    setVolume((currentVolume) => currentVolume === 0 ? lastAudibleVolume : 0)
  }

  // 点击全屏按钮时进入或退出全屏
  const toggleFullscreen = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    revealControls()
    if (!playerRef.current) return

    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return
    }

    await playerRef.current.requestFullscreen()
  }

  // 双击播放器画面时进入或退出全屏
  const handlePlayerDoubleClick = async (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation()
    revealControls()
    if (!playerRef.current) return

    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return
    }

    await playerRef.current.requestFullscreen()
  }

  // 将秒数格式化为播放器时间
  const formatTime = (seconds: number) => {
    if (!Number.isFinite(seconds)) return '00:00'

    const minutes = Math.floor(seconds / 60)
    const remainSeconds = Math.floor(seconds % 60)
    return `${String(minutes).padStart(2, '0')}:${String(remainSeconds).padStart(2, '0')}`
  }

  // 播放到剪切终点时暂停并停在终点，避免预览自动跳回开头
  const handleTimeUpdate = (video: HTMLVideoElement) => {
    if (hasTrimRange && video.currentTime >= trimEnd) {
      video.pause()
      video.currentTime = trimEnd
      setPlaying(false)
      setCurrentTime(trimEnd)
      return
    }

    setCurrentTime(video.currentTime)
    onCurrentTimeChange?.(video.currentTime)
  }

  // 开始拖动剪切手柄
  const startHandleDrag = (handle: 'start' | 'end', event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    revealControls()
    setDraggingHandle(handle)
  }

  const progressStart = hasTrimRange && duration > 0 ? (trimStart / duration) * 100 : 0
  const progressEnd = hasTrimRange && duration > 0 ? (trimEnd / duration) * 100 : 100
  const seekMin = 0
  const seekMax = duration
  const seekValue = Math.min(Math.max(currentTime, seekMin), seekMax || currentTime)
  const currentProgress = duration > 0 ? (seekValue / duration) * 100 : 0

  return (
    <div
      ref={playerRef}
      tabIndex={0}
      className="relative overflow-hidden rounded-xl bg-klein-950 aspect-video"
      onClick={(event) => {
        event.stopPropagation()
        playerRef.current?.focus()
        revealControls()
      }}
      onDoubleClick={handlePlayerDoubleClick}
      onKeyDown={handlePlayerKeyDown}
      onPointerMove={revealControls}
    >
      <video
        key={playbackUrl}
        ref={videoRef}
        src={playbackUrl}
        className="w-full h-full object-contain bg-klein-950"
        preload="metadata"
        onLoadedMetadata={(event) => {
          const nextDuration = event.currentTarget.duration || 0
          setDuration(nextDuration)
          onDurationChange?.(nextDuration)
          if (hasTrimRange && event.currentTarget.currentTime < trimStart) {
            event.currentTarget.currentTime = trimStart
            setCurrentTime(trimStart)
            onCurrentTimeChange?.(trimStart)
          }
        }}
        onTimeUpdate={(event) => handleTimeUpdate(event.currentTarget)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      {draggingOverlay && (
        <div className="absolute inset-0 bg-klein-500/15 border-2 border-klein-500 rounded-xl flex items-center justify-center">
          <span className="text-sm font-medium text-white bg-klein-600/90 px-3 py-1.5 rounded-full">
            {overlayText}
          </span>
        </div>
      )}
      <div
        className={`absolute inset-x-0 bottom-0 px-4 py-3 bg-klein-950/85 transition-transform duration-300
          ${controlsVisible ? 'translate-y-0' : 'translate-y-full'}`}
        onClick={(event) => {
          event.stopPropagation()
          revealControls()
        }}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              seekBy(-5)
            }}
            className="w-8 h-8 rounded-lg bg-white/10 text-white flex items-center justify-center hover:bg-white/18 transition-colors"
            title="后退 5 秒"
          >
            <Rewind size={16} />
          </button>
          <button
            type="button"
            onClick={togglePlayback}
            className="w-9 h-9 rounded-lg bg-white text-klein-700 flex items-center justify-center hover:bg-klein-50 transition-colors"
            title={playing ? '暂停' : '播放'}
          >
            {playing ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              seekBy(5)
            }}
            className="w-8 h-8 rounded-lg bg-white/10 text-white flex items-center justify-center hover:bg-white/18 transition-colors"
            title="快进 5 秒"
          >
            <FastForward size={16} />
          </button>
          <span className="text-[11px] text-klein-100 tabular-nums w-11">{formatTime(currentTime)}</span>
          <div ref={progressRef} className="relative flex-1 h-5 flex items-center">
            <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white/15 pointer-events-none" />
            {hasTrimRange ? (
              <div
                className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-klein-400/85 pointer-events-none"
                style={{ left: `${progressStart}%`, right: `${100 - progressEnd}%` }}
              />
            ) : (
              <div
                className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-klein-400/85 pointer-events-none"
                style={{ left: 0, right: `${100 - currentProgress}%` }}
              />
            )}
            <input
              type="range"
              min={seekMin}
              max={seekMax || 0}
              step="0.1"
              value={seekValue}
              onChange={handleSeek}
              onClick={(event) => event.stopPropagation()}
              className="relative z-10 w-full opacity-0 cursor-pointer"
            />
            <span
              className="absolute top-1/2 w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-klein-100 pointer-events-none"
              style={{ left: `${currentProgress}%` }}
            />
            {hasTrimRange && (
              <>
                <button
                  type="button"
                  onPointerDown={(event) => startHandleDrag('start', event)}
                  className="absolute z-20 top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white border border-klein-100 shadow-sm"
                  style={{ left: `${progressStart}%` }}
                  title="剪切起点"
                />
                {draggingHandle === 'start' && (
                  <span
                    className="absolute z-30 bottom-5 -translate-x-1/2 rounded-md bg-white px-2 py-1 text-[11px] font-medium text-klein-800 shadow-sm tabular-nums pointer-events-none"
                    style={{ left: `${progressStart}%` }}
                  >
                    {formatTime(trimStart)}
                  </span>
                )}
                <button
                  type="button"
                  onPointerDown={(event) => startHandleDrag('end', event)}
                  className="absolute z-20 top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white border border-klein-100 shadow-sm"
                  style={{ left: `${progressEnd}%` }}
                  title="剪切终点"
                />
                {draggingHandle === 'end' && (
                  <span
                    className="absolute z-30 bottom-5 -translate-x-1/2 rounded-md bg-white px-2 py-1 text-[11px] font-medium text-klein-800 shadow-sm tabular-nums pointer-events-none"
                    style={{ left: `${progressEnd}%` }}
                  >
                    {formatTime(trimEnd)}
                  </span>
                )}
              </>
            )}
          </div>
          <span className="text-[11px] text-klein-100 tabular-nums w-11 text-right">{formatTime(duration)}</span>
          <div className="relative group/volume">
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 h-12 w-12" />
            <div
              className={`absolute bottom-10 left-1/2 -translate-x-1/2 h-28 w-10 rounded-xl bg-klein-950/95 border border-white/10 flex flex-col items-center justify-center shadow-lg pointer-events-none group-hover/volume:pointer-events-auto transition-opacity
                ${keyboardVolumeVisible ? 'opacity-100' : 'opacity-0 group-hover/volume:opacity-100'}`}
              onClick={(event) => event.stopPropagation()}
            >
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={volume}
                onChange={handleVolumeChange}
                className="h-20 w-5 accent-klein-400"
                style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                title="音量"
              />
            </div>
            <button
              type="button"
              onClick={toggleMute}
              className="w-8 h-8 rounded-lg bg-white/10 text-white flex items-center justify-center hover:bg-white/18 transition-colors"
              title={volume === 0 ? '取消静音' : '静音'}
            >
              {volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="w-8 h-8 rounded-lg bg-white/10 text-white flex items-center justify-center hover:bg-white/18 transition-colors"
            title={fullscreen ? '退出全屏' : '全屏'}
          >
            {fullscreen ? <Minimize2 size={16} /> : <Expand size={16} />}
          </button>
        </div>
      </div>
    </div>
  )
})

export default VideoPlayer
