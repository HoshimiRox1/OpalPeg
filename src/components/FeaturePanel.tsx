// 功能面板：承载当前功能的视频处理详情页和独立功能工作区
import { useState, type DragEvent } from 'react'
import ScrollableArea from './ScrollableArea'
import VideoPlayer from './VideoPlayer'
import TrimPreviewPanel from './TrimPreviewPanel'
import CompressPreviewPanel from './CompressPreviewPanel'
import EnhancePreviewPanel from './EnhancePreviewPanel'
import MergePreviewPanel from './MergePreviewPanel'
import VideoNotesPanel from './VideoNotesPanel'
import { type Feature } from '../data/features'
import { type ShortcutValues } from '../data/shortcuts'
import { ArrowUpFromLine, Check, ChevronDown, FileVideo, X } from 'lucide-react'

interface FeaturePanelProps {
  feature: Feature
  shortcutValues: ShortcutValues
}

export default function FeaturePanel({ feature, shortcutValues }: FeaturePanelProps) {
  const [selectedVideos, setSelectedVideos] = useState<SelectedVideoItem[]>([])
  const [selectedVideo, setSelectedVideo] = useState<SelectedVideoItem | null>(null)
  const [selectingVideo, setSelectingVideo] = useState(false)
  const [draggingVideo, setDraggingVideo] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [videoListExpanded, setVideoListExpanded] = useState(false)

  const hasSelectedVideo = Boolean(selectedVideo?.playbackUrl)
  const selectedVideoKey = selectedVideo?.filePath ?? selectedVideo?.playbackUrl
  const displayVideos = [...selectedVideos].reverse()
  const isCutFeature = feature.id === 'cut'
  const isCompressFeature = feature.id === 'compress'
  const isEnhanceFeature = feature.id === 'enhance'
  const isMergeFeature = feature.id === 'merge'
  const isVideoNotesFeature = feature.id === 'video-notes'

  // 统一处理点击选择和拖拽选择返回的视频结果
  const applySelectedVideo = (result: SelectedVideoResult) => {
    const incomingVideos = result.videos?.length
      ? result.videos
      : result.filePath
        ? [result]
        : []

    if (!result.canceled && incomingVideos.length > 0) {
      const latestVideo = incomingVideos[incomingVideos.length - 1]
      setSelectedVideos((currentVideos) => [...currentVideos, ...incomingVideos])
      setSelectedVideo(latestVideo)
      setFileError(result.error ?? null)
      return
    }

    if (result.error) {
      setFileError(result.error)
    }
  }

  // 打开系统文件选择器，并保存主进程返回的真实视频路径
  const handleSelectVideo = async () => {
    if (!window.electronAPI || selectingVideo) return

    setSelectingVideo(true)
    try {
      const result = await window.electronAPI.selectVideo()
      applySelectedVideo(result)
    } finally {
      setSelectingVideo(false)
    }
  }

  // 允许上传区接收文件拖拽，并避免浏览器默认打开文件
  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDraggingVideo(true)
  }

  // 离开上传区时恢复普通状态
  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    setDraggingVideo(false)
  }

  // 接收拖拽文件路径，交给主进程批量校验后再写入前端状态
  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDraggingVideo(false)

    const filePaths = Array.from(event.dataTransfer.files)
      .map((file) => window.electronAPI?.getPathForFile(file))
      .filter((filePath): filePath is string => Boolean(filePath))

    if (!window.electronAPI || filePaths.length === 0) {
      setFileError('未读取到拖拽文件路径')
      return
    }

    const result = await window.electronAPI.acceptDroppedVideos(filePaths)
    applySelectedVideo(result)
  }

  // 空状态点击上传区时打开选择器，有视频后点击播放器不触发选文件
  const handleDropZoneClick = () => {
    if (!hasSelectedVideo) void handleSelectVideo()
  }

  // 点击待处理列表项时切换当前选中视频
  const handleSelectPendingVideo = (video: SelectedVideoItem) => {
    setSelectedVideo(video)
  }

  // 从待处理列表中移除视频，必要时自动切换当前选中项
  const handleRemovePendingVideo = (videoToRemove: SelectedVideoItem) => {
    const removeKey = videoToRemove.filePath ?? videoToRemove.playbackUrl
    const nextVideos = selectedVideos.filter((video) => (video.filePath ?? video.playbackUrl) !== removeKey)
    const removingSelectedVideo = removeKey === selectedVideoKey

    setSelectedVideos(nextVideos)
    if (removingSelectedVideo) {
      setSelectedVideo(nextVideos[0] ?? null)
    }
    if (nextVideos.length === 0) {
      setVideoListExpanded(false)
    }
  }

  // 视频合并面板调整队列顺序后，统一回写待处理列表顺序
  const handleReorderVideos = (videos: SelectedVideoItem[]) => {
    setSelectedVideos(videos)
  }

  return (
    <div className="min-w-0 flex-1 flex flex-col h-full">
      {/* Panel Body */}
      <ScrollableArea
        className="flex-1"
        contentClassName={isVideoNotesFeature ? 'min-w-0 px-4 pb-8 pt-4 sm:px-6 lg:px-8' : 'px-8 pb-8 pt-4'}
      >
        {isVideoNotesFeature ? (
          <div className="video-notes-content mx-auto">
            <VideoNotesPanel shortcutValues={shortcutValues} />
          </div>
        ) : (
          <div className="feature-panel-content mx-auto space-y-6">
            {/* Drop Zone / Preview Player */}
            <div
              role="button"
              tabIndex={0}
              onClick={handleDropZoneClick}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`relative w-full border-2 border-dashed rounded-2xl transition-all duration-300 group
            ${hasSelectedVideo ? 'p-3 cursor-default' : 'p-12 text-center cursor-pointer hover:border-klein-500 hover:bg-klein-50/50'}
            ${selectingVideo ? 'opacity-70' : ''}
            ${draggingVideo ? 'border-klein-500 bg-klein-50/70' : 'border-klein-200 bg-white'}`}
            >
            {hasSelectedVideo ? (
              <>
                <VideoPlayer
                  playbackUrl={selectedVideo?.playbackUrl}
                  draggingOverlay={draggingVideo}
                  overlayText="松开即可添加到待处理列表"
                />
                <p className="mt-2 text-right text-xs text-klein-400">
                  可继续拖拽视频到播放窗口添加，当前默认预览最新上传的视频
                </p>
              </>
            ) : (
              <>
                <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-klein-50 flex items-center justify-center
                  group-hover:bg-klein-100 transition-colors">
                  <ArrowUpFromLine size={28} className="text-klein-400 group-hover:text-klein-500 transition-colors" />
                </div>
                <p className="text-klein-800 font-medium mb-1">拖拽文件到此处</p>
                <p className="text-sm text-klein-400">
                  {draggingVideo ? '松开鼠标即可添加视频' : selectingVideo ? '正在打开文件选择器...' : '或点击选择视频文件'}
                </p>
                <p className="text-xs text-klein-300 mt-3">支持 MP4, AVI, MKV, MOV, WebM 等格式</p>
              </>
            )}
            </div>

          {/* Selected File / Pending List */}
          <div className="bg-white rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-4 py-3 flex items-center gap-3">
              <div className="w-16 h-10 rounded-md bg-klein-50 flex-shrink-0 overflow-hidden flex items-center justify-center border border-klein-100">
                {selectedVideo?.thumbnailDataUrl ? (
                  <img
                    src={selectedVideo.thumbnailDataUrl}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <FileVideo size={24} className="text-klein-500" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-klein-800 truncate">
                  {selectedVideo?.fileName ?? '尚未选择视频文件'}
                </p>
                <p className="text-xs text-klein-400 truncate">
                  {selectedVideo?.filePath ?? '点击上方上传区，从文件资源管理器中选择一个或多个视频'}
                </p>
              </div>
              <span className="text-xs bg-klein-50 text-klein-500 px-2.5 py-1 rounded-full font-medium">
                {selectedVideo?.thumbnailError ? '预览失败' : selectedVideo ? `共 ${selectedVideos.length} 个` : '待选择'}
              </span>
              {selectedVideos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setVideoListExpanded((current) => !current)}
                  className="flex items-center gap-1 text-xs bg-white text-klein-500 border border-klein-100 px-2.5 py-1 rounded-full font-medium hover:bg-klein-50 transition-colors"
                >
                  {videoListExpanded ? '收起' : '展开'}
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${videoListExpanded ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
            </div>
            {videoListExpanded && selectedVideos.length > 0 && (
              <div className="border-t border-klein-50 px-3 py-3 space-y-2 max-h-72 overflow-y-auto">
                {displayVideos.map((video, index) => {
                  const videoKey = video.filePath ?? video.playbackUrl ?? `${video.fileName}-${index}`
                  const isSelected = videoKey === selectedVideoKey

                  return (
                    <button
                      key={`${videoKey}-${index}`}
                      type="button"
                      onClick={() => handleSelectPendingVideo(video)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors
                        ${isSelected ? 'bg-klein-50 border border-klein-200' : 'border border-transparent hover:bg-klein-50/70'}`}
                    >
                      <div className="w-16 h-10 rounded-md bg-klein-50 flex-shrink-0 overflow-hidden flex items-center justify-center border border-klein-100">
                        {video.thumbnailDataUrl ? (
                          <img src={video.thumbnailDataUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <FileVideo size={20} className="text-klein-500" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-klein-800 truncate">{video.fileName ?? '未命名视频'}</p>
                        <p className="text-xs text-klein-400 truncate">{video.filePath ?? '未读取到文件路径'}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <div className={`w-6 h-6 rounded-full flex items-center justify-center
                          ${isSelected ? 'bg-klein-500 text-white' : 'bg-klein-50 text-klein-300'}`}
                        >
                          {isSelected ? <Check size={14} /> : <span className="text-[11px]">{index + 1}</span>}
                        </div>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation()
                            handleRemovePendingVideo(video)
                          }}
                          className="w-6 h-6 rounded-full bg-klein-50 text-klein-300 flex items-center justify-center hover:bg-red-50 hover:text-red-500 transition-colors"
                          title="移除视频"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          {fileError && (
            <p className="text-xs text-red-500 -mt-4">{fileError}</p>
          )}

          {isCutFeature ? (
            <TrimPreviewPanel selectedVideo={selectedVideo} />
          ) : isCompressFeature ? (
            <CompressPreviewPanel selectedVideo={selectedVideo} icon={feature.icon} />
          ) : isEnhanceFeature ? (
            <EnhancePreviewPanel selectedVideo={selectedVideo} icon={feature.icon} />
          ) : isMergeFeature ? (
            <MergePreviewPanel
              selectedVideo={selectedVideo}
              selectedVideos={selectedVideos}
              icon={feature.icon}
              onReorderVideos={handleReorderVideos}
            />
          ) : (
          ) : (
            <>
              {/* Options Placeholder */}
              <div className="bg-white rounded-xl p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
                <h3 className="text-sm font-semibold text-klein-900 mb-4">功能参数</h3>
                <div className="grid grid-cols-2 gap-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="space-y-2">
                      <div className="h-4 w-16 bg-klein-100 rounded animate-pulse" />
                      <div className="h-9 w-full bg-klein-50 rounded-lg" />
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3 pt-2">
                <button className="px-6 py-2.5 bg-klein-500 text-white rounded-xl
                  font-medium text-sm shadow-sm shadow-klein-500/20 hover:bg-klein-600
                  transition-all duration-200 active:scale-[0.98]">
                  开始执行
                </button>
                <button className="px-6 py-2.5 bg-white text-klein-500 rounded-xl font-medium text-sm
                  hover:bg-klein-50 transition-all duration-200">
                  重置
                </button>
                <span className="text-xs text-klein-300 ml-auto">功能示例面板 · 待实现</span>
              </div>
            </>
          )}
          </div>
        )}
      </ScrollableArea>
    </div>
  )
}
