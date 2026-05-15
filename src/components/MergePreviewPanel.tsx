// 视频合并预览面板：复用结果预览外壳，展示待合并队列和输出策略占位
import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { GripVertical, type LucideIcon } from 'lucide-react'
import ResultPreviewShell from './ResultPreviewShell'
import ProgressBar from './ProgressBar'
import AbortTaskButton from './AbortTaskButton'

interface MergePreviewPanelProps {
  selectedVideo: SelectedVideoItem | null
  selectedVideos: SelectedVideoItem[]
  icon: LucideIcon
  onReorderVideos: (videos: SelectedVideoItem[]) => void
}

type MergeMode = 'copy' | 'reencode'

export default function MergePreviewPanel({
  selectedVideo,
  selectedVideos,
  icon,
  onReorderVideos,
}: MergePreviewPanelProps) {
  const [mergeMode, setMergeMode] = useState<MergeMode>('reencode')
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)
  const [merging, setMerging] = useState(false)
  const [mergeProgress, setMergeProgress] = useState(0)
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [targetFps, setTargetFps] = useState(60)
  const canMerge = selectedVideos.length >= 2
  const videoKeys = selectedVideos.map((video) => video.filePath ?? video.playbackUrl ?? video.fileName ?? '').join('|')

  const totalDurationSeconds = useMemo(() => (
    selectedVideos.reduce((sum, video) => sum + (video.durationSeconds ?? 0), 0)
  ), [selectedVideos])

  const totalDurationText = useMemo(() => {
    const totalSeconds = totalDurationSeconds
    if (totalSeconds <= 0) return '未读取'

    const hours = Math.floor(totalSeconds / 3600)
    const minutes = Math.floor((totalSeconds % 3600) / 60)
    const seconds = Math.round(totalSeconds % 60)
    return hours > 0
      ? `${hours}h ${minutes}m ${seconds}s`
      : `${minutes}m ${seconds}s`
  }, [totalDurationSeconds])

  // 队列变化后清理上一轮执行状态，避免输出结果和当前队列不一致
  useEffect(() => {
    setMerging(false)
    setMergeProgress(0)
    setResultPath(null)
    setError(null)
  }, [videoKeys])

  // 订阅主进程推送的合并进度
  useEffect(() => {
    if (!window.electronAPI?.onMergeProgress) return

    return window.electronAPI.onMergeProgress((progress) => {
      setMergeProgress(progress.percent)
    })
  }, [])

  // 格式化队列里每个视频的时长，供合并前检查顺序使用
  const formatDuration = (durationSeconds?: number) => {
    if (!durationSeconds || durationSeconds <= 0) return '时长未知'
    const minutes = Math.floor(durationSeconds / 60)
    const seconds = Math.round(durationSeconds % 60)
    return `${minutes}:${seconds.toString().padStart(2, '0')}`
  }

  // 拖拽释放时把源行移动到目标行位置，并回写给父组件作为新的合并顺序
  const handleQueueDrop = (targetIndex: number) => {
    if (draggingIndex === null || draggingIndex === targetIndex) {
      setDraggingIndex(null)
      setDragOverIndex(null)
      return
    }

    const nextVideos = [...selectedVideos]
    const [draggedVideo] = nextVideos.splice(draggingIndex, 1)
    nextVideos.splice(targetIndex, 0, draggedVideo)
    onReorderVideos(nextVideos)
    setDraggingIndex(null)
    setDragOverIndex(null)
  }

  // 允许行之间接收拖拽释放，并阻止浏览器把拖拽内容当作文件打开
  const handleQueueDragOver = (event: DragEvent<HTMLDivElement>, index: number) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDragOverIndex(index)
  }

  // 执行视频合并，默认模式为 GPU 优先重编码
  const handleMergeVideo = async () => {
    if (!window.electronAPI?.mergeVideo || !canMerge || merging) return

    const inputPaths = selectedVideos
      .map((video) => video.filePath)
      .filter((filePath): filePath is string => Boolean(filePath))
    if (inputPaths.length < 2) {
      setError('至少需要两个可读取路径的视频')
      return
    }

    setMerging(true)
    setMergeProgress(0)
    setResultPath(null)
    setError(null)
    try {
      const result = await window.electronAPI.mergeVideo({
        inputPaths,
        mode: mergeMode,
        totalDurationSeconds: totalDurationSeconds > 0 ? totalDurationSeconds : undefined,
        targetFps,
      })

      if (result.success) {
        setResultPath(result.outputPath ?? null)
      } else if (result.aborted) {
        setError('任务已中止')
      } else {
        setError(result.error ?? '视频合并失败')
      }
    } finally {
      setMerging(false)
    }
  }

  // 中止当前合并任务
  const handleAbortMerge = async () => {
    if (!window.electronAPI?.cancelMergeTask || !merging) return
    const result = await window.electronAPI.cancelMergeTask()
    if (!result.success) {
      setError(result.error ?? '中止合并失败')
      return
    }
    setError('任务已中止')
    setMerging(false)
  }

  const queueBlock = (
    <div className="rounded-xl border border-klein-100 bg-klein-50/70 px-4 py-4 space-y-4">
      <div className="grid grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg bg-white px-3 py-2">
          <p className="text-klein-300">合并数量</p>
          <p className="font-semibold text-klein-800 tabular-nums">{selectedVideos.length} 个视频</p>
        </div>
        <div className="rounded-lg bg-white px-3 py-2">
          <p className="text-klein-300">总时长</p>
          <p className="font-semibold text-klein-800 tabular-nums">{totalDurationText}</p>
        </div>
        <div className="rounded-lg bg-white px-3 py-2">
          <p className="text-klein-300">输出容器</p>
          <p className="font-semibold text-klein-800">MP4</p>
        </div>
        <div className="rounded-lg bg-white px-3 py-2">
          <p className="text-klein-300">目标帧率</p>
          <div className="mt-1 flex items-center gap-1">
            <input
              type="number"
              min={1}
              max={240}
              step={1}
              value={targetFps}
              onChange={(event) => {
                const nextFps = Number(event.target.value)
                if (!Number.isFinite(nextFps)) return
                setTargetFps(Math.min(Math.max(Math.round(nextFps), 1), 240))
              }}
              disabled={merging}
              className="h-6 w-14 rounded-md border border-klein-100 bg-klein-50 px-2 text-xs font-semibold text-klein-800 outline-none focus:border-klein-300 disabled:opacity-60"
              aria-label="目标帧率"
            />
            <span className="text-[11px] font-medium text-klein-400">fps</span>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-klein-900">合并队列</p>
            <p className="text-xs text-klein-400">拖拽队列行即可调整最终合并顺序</p>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${canMerge ? 'bg-white text-klein-500' : 'bg-white text-klein-300'}`}>
            {canMerge ? '已满足合并条件' : '至少需要 2 个视频'}
          </span>
        </div>

        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {selectedVideos.length > 0 ? (
            selectedVideos.map((video, index) => {
              const isDragging = draggingIndex === index
              const isDragTarget = dragOverIndex === index && draggingIndex !== index

              return (
                <div
                  key={`${video.filePath ?? video.playbackUrl ?? video.fileName}-${index}`}
                  draggable
                  onDragStart={(event) => {
                    setDraggingIndex(index)
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', String(index))
                  }}
                  onDragOver={(event) => handleQueueDragOver(event, index)}
                  onDrop={() => handleQueueDrop(index)}
                  onDragEnd={() => {
                    setDraggingIndex(null)
                    setDragOverIndex(null)
                  }}
                  className={`flex cursor-grab items-center gap-3 rounded-lg px-3 py-2.5 border transition-all duration-150 active:cursor-grabbing
                    ${isDragging ? 'scale-[0.99] border-klein-300 bg-klein-50 opacity-70 shadow-sm' : 'bg-white'}
                    ${isDragTarget ? 'border-klein-400 bg-klein-50 shadow-sm shadow-klein-100' : 'border-transparent'}`}
                >
                <GripVertical size={15} className={`flex-shrink-0 ${isDragging ? 'text-klein-500' : 'text-klein-300'}`} />
                <div className="h-7 w-7 rounded-full bg-klein-500 text-white text-xs font-semibold flex items-center justify-center flex-shrink-0">
                  {index + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-klein-800 truncate">{video.fileName ?? '未命名视频'}</p>
                  <p className="text-xs text-klein-300 truncate">{video.filePath ?? '未读取到文件路径'}</p>
                </div>
                <span className="text-xs text-klein-400 tabular-nums flex-shrink-0">
                  {formatDuration(video.durationSeconds)}
                </span>
                </div>
              )
            })
          ) : (
            <div className="rounded-lg bg-white px-3 py-4 text-center text-sm text-klein-400">
              先选择或拖拽多个视频，合并队列会显示在这里
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setMergeMode('copy')}
          disabled={merging}
          className={`rounded-lg px-3 py-3 text-left border transition-colors ${mergeMode === 'copy' ? 'border-klein-200 bg-white' : 'border-klein-100 bg-klein-100/60 hover:bg-klein-50'}`}
        >
          <p className="text-sm font-semibold text-klein-800">快速拼接</p>
          <p className="text-xs text-klein-400">优先不重编码，要求素材编码参数接近</p>
        </button>
        <button
          type="button"
          onClick={() => setMergeMode('reencode')}
          disabled={merging}
          className={`rounded-lg px-3 py-3 text-left border transition-colors ${mergeMode === 'reencode' ? 'border-klein-200 bg-white' : 'border-klein-100 bg-klein-100/60 hover:bg-klein-50'}`}
        >
          <p className="text-sm font-semibold text-klein-800">统一重编码</p>
          <p className="text-xs text-klein-400">更稳但更慢，适合参数不一致的素材</p>
        </button>
      </div>
    </div>
  )

  const progressBlock = merging ? (
    <ProgressBar value={mergeProgress} label="合并进度" />
  ) : null

  const actionBlock = (
    <>
      <button
        type="button"
        onClick={handleMergeVideo}
        disabled={!canMerge || merging}
        className="h-10 px-5 bg-klein-500 text-white rounded-xl font-medium text-sm shadow-sm shadow-klein-500/20 hover:bg-klein-600 disabled:opacity-50 disabled:hover:bg-klein-500 transition-all duration-200 active:scale-[0.98]"
        title={canMerge ? '按当前队列顺序合并视频' : '至少需要两个视频才能合并'}
      >
        {merging ? '合并中...' : '开始合并'}
      </button>
      <AbortTaskButton
        visible={merging}
        onAbort={() => {
          void handleAbortMerge()
        }}
      />
      <button
        type="button"
        onClick={() => setMergeMode('reencode')}
        disabled={merging}
        className="h-10 px-5 bg-white text-klein-500 rounded-xl font-medium text-sm hover:bg-klein-50 transition-all duration-200"
      >
        重置策略
      </button>
    </>
  )

  return (
    <ResultPreviewShell
      selectedVideo={selectedVideo}
      icon={icon}
      title="合并预览"
      description="复用结果预览外壳，先确认合并顺序、总时长和输出策略"
      placeholderBlock={queueBlock}
      actionBlock={actionBlock}
      progressBlock={progressBlock}
      resultMessage={resultPath ? `已输出：${resultPath}` : error ?? (canMerge ? '默认使用 GPU 优先重编码；如素材编码参数一致，也可切换快速拼接' : '请至少添加两个视频后再进行合并')}
    />
  )
}
