// 任务中止按钮：运行中在动作区滑入显示，统一复用于剪切、压缩和画质增强
interface AbortTaskButtonProps {
  visible: boolean
  disabled?: boolean
  onAbort: () => void
}

export default function AbortTaskButton({ visible, disabled = false, onAbort }: AbortTaskButtonProps) {
  return (
    <div
      className={`overflow-hidden transition-all duration-300 ease-out ${visible ? 'w-[96px] opacity-100' : 'w-0 opacity-0'}`}
      aria-hidden={!visible}
    >
      <button
        type="button"
        onClick={onAbort}
        disabled={!visible || disabled}
        className="h-10 w-24 bg-red-500 text-white rounded-xl font-medium text-sm hover:bg-red-600 disabled:opacity-50 transition-all duration-200 active:scale-[0.98]"
      >
        中止任务
      </button>
    </div>
  )
}
