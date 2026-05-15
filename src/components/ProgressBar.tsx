// 进度条：展示长任务的百分比进度，供视频剪切等处理任务复用
interface ProgressBarProps {
  value: number
  label?: string
  status?: string
}

export default function ProgressBar({ value, label, status }: ProgressBarProps) {
  const safeValue = Math.min(Math.max(value, 0), 100)

  return (
    <div className="rounded-lg bg-klein-50 px-3 py-2 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-klein-700">{label ?? '处理中'}</span>
        <span className="text-xs text-klein-400 tabular-nums">{status ?? `${safeValue.toFixed(0)}%`}</span>
      </div>
      <div className="h-2 rounded-full bg-klein-100 overflow-hidden">
        <div
          className="h-full rounded-full bg-klein-500 transition-[width] duration-200"
          style={{ width: `${safeValue}%` }}
        />
      </div>
    </div>
  )
}
