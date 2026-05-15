// 快捷键配置：提供默认快捷键、显示格式化和按键匹配工具
export type ShortcutId = 'addNote' | 'captureFrame' | 'toggleComplete' | 'focusNoteInput'

export type ShortcutValues = Record<ShortcutId, string>

export interface ShortcutSetting {
  id: ShortcutId
  label: string
  defaultValue: string
}

interface KeyboardShortcutEvent {
  key: string
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
}

export const shortcutSettings: ShortcutSetting[] = [
  { id: 'addNote', label: '添加笔记', defaultValue: 'Shift + Enter' },
  { id: 'captureFrame', label: '截图当前帧', defaultValue: 'Alt + C' },
  { id: 'toggleComplete', label: '标记完成', defaultValue: 'Alt + Enter' },
  { id: 'focusNoteInput', label: '聚焦笔记输入框', defaultValue: 'Ctrl + N' },
]

export const defaultShortcutValues: ShortcutValues = shortcutSettings.reduce(
  (values, shortcut) => ({ ...values, [shortcut.id]: shortcut.defaultValue }),
  {} as ShortcutValues,
)

// 把键盘事件转换成用户可读的快捷键组合
export function formatKeyboardShortcut(event: KeyboardShortcutEvent) {
  const keyLabels: string[] = []

  if (event.ctrlKey) keyLabels.push('Ctrl')
  if (event.shiftKey) keyLabels.push('Shift')
  if (event.altKey) keyLabels.push('Alt')
  if (event.metaKey) keyLabels.push('Meta')

  const normalizedKey = formatShortcutKey(event.key)
  if (normalizedKey && !keyLabels.includes(normalizedKey)) {
    keyLabels.push(normalizedKey)
  }

  return keyLabels.length >= 2 ? keyLabels.join(' + ') : ''
}

// 判断当前键盘事件是否命中目标快捷键
export function isShortcutMatch(event: KeyboardShortcutEvent, shortcutValue: string) {
  return Boolean(shortcutValue) && formatKeyboardShortcut(event) === shortcutValue
}

// 统一特殊键显示名称，避免直接暴露浏览器原始 key 值
function formatShortcutKey(key: string) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return ''
  if (key === ' ') return 'Space'
  if (key === 'Escape') return 'Esc'
  if (key.length === 1) return key.toUpperCase()

  return key
}
