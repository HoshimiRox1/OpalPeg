// 设置弹窗组件：承载设置页签与各页内容，避免与 Sidebar 直接耦合
import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { formatKeyboardShortcut, shortcutSettings, type ShortcutId, type ShortcutValues } from '../data/shortcuts'

type SettingsTab = 'ffmpeg' | 'styleSwitch' | 'shortcuts' | 'general'
type ThemeMode = 'light' | 'dark'

interface SettingsModalProps {
  open: boolean
  ffmpegPath: string
  onFfmpegPathChange: (path: string) => void
  themeMode: ThemeMode
  onThemeModeChange: (mode: ThemeMode) => void
  themePalette: 'klein' | 'mint' | 'rose'
  onThemePaletteChange: (palette: 'klein' | 'mint' | 'rose') => void
  shortcutValues: ShortcutValues
  onShortcutValuesChange: (values: ShortcutValues) => void
  onClose: () => void
}

export default function SettingsModal({
  open,
  ffmpegPath,
  onFfmpegPathChange,
  themeMode,
  onThemeModeChange,
  themePalette,
  onThemePaletteChange,
  shortcutValues,
  onShortcutValuesChange,
  onClose,
}: SettingsModalProps) {
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('ffmpeg')
  const [recordingShortcutId, setRecordingShortcutId] = useState<ShortcutId | null>(null)
  const isDark = themeMode === 'dark'

  // 弹窗开启时默认回到 FFmpeg 页签
  useEffect(() => {
    if (open) setSettingsTab('ffmpeg')
  }, [open])

  // 打开主进程文件选择器并回填真实 exe 路径
  const handleSelectFfmpeg = async () => {
    const selectedResult = await window.electronAPI?.selectFfmpegPath()
    if (selectedResult?.canceled || !selectedResult?.directoryPath) {
      return
    }

    onFfmpegPathChange(selectedResult.directoryPath)
  }

  // 点击快捷键输入框后进入监听模式，不允许普通文本输入
  const handleShortcutKeyDown = (shortcutId: ShortcutId, event: ReactKeyboardEvent<HTMLInputElement>) => {
    event.preventDefault()
    event.stopPropagation()

    if (event.key === 'Escape') {
      setRecordingShortcutId(null)
      event.currentTarget.blur()
      return
    }

    const shortcutValue = formatKeyboardShortcut(event)
    if (!shortcutValue) {
      return
    }

    onShortcutValuesChange({ ...shortcutValues, [shortcutId]: shortcutValue })
    setRecordingShortcutId(null)
    event.currentTarget.blur()
  }

  if (!open) return null

  return (
    <div data-settings-modal="true" className="absolute inset-0 z-40 flex items-center justify-center bg-klein-950/24 px-6">
      <section className={`no-drag h-[520px] w-full max-w-[760px] overflow-hidden rounded-2xl border shadow-xl ${
        isDark
          ? 'border-slate-700 bg-slate-900 text-slate-100 shadow-slate-950/40'
          : 'border-klein-100 bg-white text-klein-900 shadow-klein-900/10'
      }`}>
        <header className="flex items-center justify-between px-5 py-3.5">
          <h2 className={`text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-klein-900'}`}>设置</h2>
          <button
            type="button"
            onClick={onClose}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              isDark ? 'text-slate-300 hover:bg-slate-800 hover:text-slate-100' : 'text-klein-500 hover:bg-klein-50 hover:text-klein-700'
            }`}
            title="关闭设置"
            aria-label="关闭设置"
          >
            <X size={16} />
          </button>
        </header>
        <div className="flex h-[calc(100%-57px)]">
          <aside className={`w-44 border-r px-2 py-3 ${isDark ? 'border-slate-700 bg-slate-900' : 'border-klein-100 bg-white'}`}>
            <button
              type="button"
              onClick={() => setSettingsTab('ffmpeg')}
              className={`mb-1.5 w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                settingsTab === 'ffmpeg'
                  ? 'bg-klein-500 text-white'
                  : isDark
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-klein-700 hover:bg-klein-50'
              }`}
            >
              ffmpeg路径
            </button>
            <button
              type="button"
              onClick={() => setSettingsTab('styleSwitch')}
              className={`mb-1.5 w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                settingsTab === 'styleSwitch'
                  ? 'bg-klein-500 text-white'
                  : isDark
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-klein-700 hover:bg-klein-50'
              }`}
            >
              风格切换
            </button>
            <button
              type="button"
              onClick={() => setSettingsTab('shortcuts')}
              className={`mb-3 w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                settingsTab === 'shortcuts'
                  ? 'bg-klein-500 text-white'
                  : isDark
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-klein-700 hover:bg-klein-50'
              }`}
            >
              快捷键
            </button>
            <button
              type="button"
              onClick={() => setSettingsTab('general')}
              className={`w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                settingsTab === 'general'
                  ? 'bg-klein-500 text-white'
                  : isDark
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-klein-700 hover:bg-klein-50'
              }`}
            >
              通用设置
            </button>
          </aside>
          <div className="flex-1 px-6 py-5">
            {settingsTab === 'ffmpeg' ? (
              <div className="space-y-3">
                <h3 className={`text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-klein-900'}`}>ffmpeg路径</h3>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-klein-500'}`}>这里保存的是 FFmpeg 所在目录，程序会固定读取该目录下第一层的 ffmpeg.exe。</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={ffmpegPath}
                    onChange={(event) => {
                      const nextPath = event.target.value
                      onFfmpegPathChange(nextPath)
                    }}
                    placeholder="例如：D:\\ffmpeg\\bin"
                    className={`h-10 flex-1 rounded-lg border px-3 text-sm outline-none transition-colors ${
                      isDark
                        ? 'border-slate-700 bg-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-klein-400'
                        : 'border-klein-200 text-klein-800 placeholder:text-klein-300 focus:border-klein-400'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void handleSelectFfmpeg()
                    }}
                    className={`h-10 rounded-lg border px-4 text-sm font-medium transition-colors ${
                      isDark ? 'border-slate-700 text-slate-200 hover:bg-slate-800' : 'border-klein-200 text-klein-700 hover:bg-klein-50'
                    }`}
                  >
                    选择
                  </button>
                </div>
              </div>
            ) : settingsTab === 'styleSwitch' ? (
              <div className="space-y-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className={`text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-klein-900'}`}>整体风格</h3>
                    <div className={`inline-flex rounded-lg border p-1 ${isDark ? 'border-slate-700 bg-slate-900' : 'border-klein-200 bg-white'}`}>
                      <button
                        type="button"
                        onClick={() => onThemeModeChange('light')}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                          themeMode === 'light' ? 'bg-klein-500 text-white' : 'text-klein-600 hover:bg-klein-50'
                        }`}
                      >
                        浅色
                      </button>
                      <button
                        type="button"
                        onClick={() => onThemeModeChange('dark')}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                          themeMode === 'dark' ? 'bg-klein-500 text-white' : 'text-klein-600 hover:bg-klein-50'
                        }`}
                      >
                        深色
                      </button>
                      <button
                        type="button"
                        disabled
                        className={`cursor-not-allowed rounded-md px-3 py-1.5 text-xs font-medium ${
                          isDark ? 'text-slate-500' : 'text-klein-300'
                        }`}
                        title="占位，暂未实现"
                      >
                        跟随系统
                      </button>
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  <h3 className={`text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-klein-900'}`}>界面色系</h3>
                  <div className="grid grid-cols-3 gap-x-4 gap-y-5">
                    <button
                      type="button"
                      onClick={() => onThemePaletteChange('klein')}
                      className="flex flex-col items-center gap-2"
                    >
                      <span
                        className={`h-10 w-10 rounded-full border ${
                          themePalette === 'klein' ? 'border-klein-400 ring-2 ring-klein-200' : 'border-klein-200'
                        }`}
                        style={{ background: 'linear-gradient(135deg, #1a56ff 50%, #ffffff 50%)' }}
                      />
                      <span className={`text-xs ${isDark ? 'text-slate-200' : 'text-klein-700'}`}>克莱因蓝</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onThemePaletteChange('mint')}
                      className="flex flex-col items-center gap-2"
                    >
                      <span
                        className={`h-10 w-10 rounded-full border ${
                          themePalette === 'mint' ? 'border-klein-400 ring-2 ring-klein-200' : 'border-klein-200'
                        }`}
                        style={{ background: 'linear-gradient(135deg, #10b981 50%, #ffffff 50%)' }}
                      />
                      <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-klein-500'}`}>浅绿色系</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onThemePaletteChange('rose')}
                      className="flex flex-col items-center gap-2"
                    >
                      <span
                        className={`h-10 w-10 rounded-full border ${
                          themePalette === 'rose' ? 'border-klein-400 ring-2 ring-klein-200' : 'border-klein-200'
                        }`}
                        style={{ background: 'linear-gradient(135deg, #ff4d97 50%, #ffffff 50%)' }}
                      />
                      <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-klein-500'}`}>粉色系</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : settingsTab === 'shortcuts' ? (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h3 className={`text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-klein-900'}`}>快捷键</h3>
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-klein-500'}`}>点击右侧输入框后，直接按下两个键组成的快捷键。</p>
                </div>

                <div className={`overflow-hidden rounded-xl border ${isDark ? 'border-slate-700' : 'border-klein-100'}`}>
                  {shortcutSettings.map((shortcut, index) => (
                    <div
                      key={shortcut.id}
                      className={`flex items-center justify-between gap-4 px-4 py-3 ${
                        index > 0 ? isDark ? 'border-t border-slate-700' : 'border-t border-klein-100' : ''
                      }`}
                    >
                      <span className={`min-w-0 flex-1 truncate text-sm font-medium ${isDark ? 'text-slate-200' : 'text-klein-800'}`}>
                        {shortcut.label}
                      </span>
                      <input
                        type="text"
                        readOnly
                        value={recordingShortcutId === shortcut.id ? '按下快捷键...' : shortcutValues[shortcut.id]}
                        onFocus={() => setRecordingShortcutId(shortcut.id)}
                        onClick={() => setRecordingShortcutId(shortcut.id)}
                        onBlur={() => setRecordingShortcutId((currentId) => (currentId === shortcut.id ? null : currentId))}
                        onKeyDown={(event) => handleShortcutKeyDown(shortcut.id, event)}
                        className={`h-9 w-44 cursor-pointer rounded-lg border px-3 text-right text-sm font-semibold outline-none transition-colors ${
                          recordingShortcutId === shortcut.id
                            ? 'border-klein-400 bg-klein-50 text-klein-700'
                            : isDark
                              ? 'border-slate-700 bg-slate-800 text-slate-100'
                              : 'border-klein-200 bg-white text-klein-700'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <h3 className={`text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-klein-900'}`}>通用设置</h3>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-klein-500'}`}>预留项，后续扩展输出目录与任务默认参数。</p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
