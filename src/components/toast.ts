// 通用通知事件：让任意组件触发应用级右上角通知卡片
export type ToastType = 'success' | 'error' | 'warning'

export interface ToastPayload {
  type: ToastType
  message: string
  durationMs?: number
}

export const TOAST_EVENT_NAME = 'opalpeg:toast'

// 触发应用级通知
export function showToast(payload: ToastPayload) {
  window.dispatchEvent(new CustomEvent<ToastPayload>(TOAST_EVENT_NAME, { detail: payload }))
}
