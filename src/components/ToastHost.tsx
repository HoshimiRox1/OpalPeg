// 通用通知宿主：在应用右上角显示成功、失败和警告通知卡片
import { useEffect, useRef, useState } from 'react'
import { TOAST_EVENT_NAME, type ToastPayload } from './toast'

interface ToastItem extends ToastPayload {
  id: number
}

// 应用级通知卡片容器
export default function ToastHost() {
  const [toast, setToast] = useState<ToastItem | null>(null)
  const [isLeaving, setIsLeaving] = useState(false)
  const timerRef = useRef<number | null>(null)
  const leaveTimerRef = useRef<number | null>(null)

  useEffect(() => {
    // 先播放向右滑出动画，再真正移除通知
    const dismissToast = () => {
      setIsLeaving(true)
      if (leaveTimerRef.current) {
        window.clearTimeout(leaveTimerRef.current)
      }

      leaveTimerRef.current = window.setTimeout(() => {
        setToast(null)
        setIsLeaving(false)
        leaveTimerRef.current = null
      }, 220)
    }

    const handleToastEvent = (event: Event) => {
      const payload = (event as CustomEvent<ToastPayload>).detail
      if (!payload?.message) {
        return
      }

      if (leaveTimerRef.current) {
        window.clearTimeout(leaveTimerRef.current)
        leaveTimerRef.current = null
      }
      setIsLeaving(false)
      setToast({ ...payload, id: Date.now() })
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
      }

      timerRef.current = window.setTimeout(dismissToast, payload.durationMs ?? 2600)
    }

    window.addEventListener(TOAST_EVENT_NAME, handleToastEvent)
    return () => {
      window.removeEventListener(TOAST_EVENT_NAME, handleToastEvent)
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
      }
      if (leaveTimerRef.current) {
        window.clearTimeout(leaveTimerRef.current)
      }
    }
  }, [])

  if (!toast) {
    return null
  }

  return (
    <div className="pointer-events-none fixed right-6 top-12 z-[70] max-w-[18rem]">
      <div className={`rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg transition-[opacity,transform] duration-200 ease-in-out
        ${isLeaving ? 'translate-x-8 opacity-0' : 'translate-x-0 opacity-100'}
        ${toast.type === 'success'
          ? 'border-emerald-100 bg-emerald-50 text-emerald-700'
          : toast.type === 'error'
            ? 'border-red-100 bg-red-50 text-red-600'
            : 'border-amber-100 bg-amber-50 text-amber-700'}`}
      >
        {toast.message}
      </div>
    </div>
  )
}
