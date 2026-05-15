// 结果预览外壳：复用结果预览卡片、视频窗口和可替换组件占位区
import { type ReactNode } from 'react'
import { PanelBottom, type LucideIcon } from 'lucide-react'
import VideoPlayer from './VideoPlayer'

interface ResultPreviewShellProps {
  selectedVideo: SelectedVideoItem | null
  icon?: LucideIcon
  title?: string
  description?: string
  placeholderBlock?: ReactNode
  actionBlock?: ReactNode
  progressBlock?: ReactNode
  resultMessage?: string | null
}

function PlaceholderBlock() {
  return (
    <div className="rounded-lg bg-klein-50 border border-klein-100 px-3 py-3 text-center text-sm font-medium text-klein-400">
      可替换组件
    </div>
  )
}

export default function ResultPreviewShell({
  selectedVideo,
  icon: Icon = PanelBottom,
  title = '结果预览',
  description = '预览当前功能处理后的结果',
  placeholderBlock,
  actionBlock,
  progressBlock,
  resultMessage,
}: ResultPreviewShellProps) {
  return (
    <div className="bg-white rounded-xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-klein-50 text-klein-500 flex items-center justify-center">
            <Icon size={16} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-klein-900">{title}</h3>
            <p className="text-xs text-klein-400">{description}</p>
          </div>
        </div>
      </div>

      {selectedVideo?.playbackUrl ? (
        <VideoPlayer playbackUrl={selectedVideo.playbackUrl} />
      ) : (
        <div className="aspect-video rounded-xl bg-klein-50 border border-klein-100 flex items-center justify-center text-sm text-klein-400">
          选择视频后显示结果预览
        </div>
      )}

      {placeholderBlock ?? <PlaceholderBlock />}

      {progressBlock}

      <div className="flex flex-wrap items-center gap-3">
        {actionBlock ?? (
          <button
            type="button"
            className="h-10 px-5 bg-klein-500 text-white rounded-xl font-medium text-sm shadow-sm shadow-klein-500/20 hover:bg-klein-600 transition-all duration-200 active:scale-[0.98]"
          >
            输出按钮
          </button>
        )}
      </div>

      <p className="text-xs text-klein-300 truncate" title={resultMessage ?? undefined}>
        {resultMessage ?? '输出说明文本'}
      </p>
    </div>
  )
}
