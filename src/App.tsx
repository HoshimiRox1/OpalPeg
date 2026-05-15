// 应用根组件：组织整体布局，并同步 FFmpeg 可用状态
import { useEffect, useRef, useState } from 'react'
import { Menu } from 'lucide-react'
import TitleBar from './components/TitleBar'
import Sidebar from './components/Sidebar'
import SettingsModal from './components/SettingsModal'
import FeaturePanel from './components/FeaturePanel'
import ToastHost from './components/ToastHost'
import { features, type Feature } from './data/features'
import { defaultShortcutValues, type ShortcutValues } from './data/shortcuts'

export default function App() {
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>('light')
  const [themePalette, setThemePalette] = useState<'klein' | 'mint' | 'rose'>('klein')
  const [activeFeature, setActiveFeature] = useState<Feature>(features[0])
  const [ffmpegReady, setFfmpegReady] = useState(false)
  const [ffmpegPath, setFfmpegPath] = useState('')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [shortcutValues, setShortcutValues] = useState<ShortcutValues>(defaultShortcutValues)
  const hasLoadedShortcutValuesRef = useRef(false)
  const hasLoadedFfmpegPathRef = useRef(false)

  // 刷新设置页保存目录对应的 FFmpeg 就绪状态
  const refreshFfmpegStatus = async () => {
    const status = await window.electronAPI?.checkFfmpeg()
    setFfmpegReady(Boolean(status?.ready))
  }

  useEffect(() => {
    let isMounted = true

    const loadSavedFfmpegPath = async () => {
      try {
        const savedFfmpegPath = await window.electronAPI?.loadFfmpegPath()
        if (isMounted) {
          setFfmpegPath(typeof savedFfmpegPath === 'string' ? savedFfmpegPath : '')
          await refreshFfmpegStatus()
        }
      } finally {
        if (isMounted) {
          hasLoadedFfmpegPathRef.current = true
        }
      }
    }

    void loadSavedFfmpegPath().catch(() => {
      if (isMounted) {
        hasLoadedFfmpegPathRef.current = true
      }
    })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    let isMounted = true

    // 启动后加载已持久化的快捷键配置
    const loadSavedShortcutValues = async () => {
      try {
        const savedShortcutValues = await window.electronAPI?.loadShortcutValues()
        if (isMounted && savedShortcutValues) {
          setShortcutValues(savedShortcutValues)
        }
      } finally {
        if (isMounted) {
          hasLoadedShortcutValuesRef.current = true
        }
      }
    }

    void loadSavedShortcutValues().catch(() => {
      if (isMounted) {
        hasLoadedShortcutValuesRef.current = true
      }
    })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (!hasLoadedShortcutValuesRef.current) {
      return
    }

    const savePromise = window.electronAPI?.saveShortcutValues(shortcutValues)
    void savePromise?.catch(() => undefined)
  }, [shortcutValues])

  useEffect(() => {
    if (!hasLoadedFfmpegPathRef.current) {
      return
    }

    void (async () => {
      const saveResult = await window.electronAPI?.saveFfmpegPath(ffmpegPath)
      if (!saveResult?.success) {
        return
      }

      await refreshFfmpegStatus()
    })().catch(() => undefined)
  }, [ffmpegPath])

  return (
    <div className={`h-screen w-screen flex flex-col ${
      themePalette === 'mint' ? 'theme-palette-mint' : themePalette === 'rose' ? 'theme-palette-rose' : ''
    } ${themeMode === 'dark' ? 'theme-dark' : ''}`}>
      <TitleBar />
      <div className="relative flex flex-1 overflow-hidden">
        <Sidebar
          activeId={activeFeature.id}
          onSelect={setActiveFeature}
          ffmpegReady={ffmpegReady}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((current) => !current)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        <main className="min-w-0 flex-1 flex flex-col">
          <FeaturePanel feature={activeFeature} shortcutValues={shortcutValues} />
        </main>
        <SettingsModal
          open={settingsOpen}
          ffmpegPath={ffmpegPath}
          onFfmpegPathChange={setFfmpegPath}
          themeMode={themeMode}
          onThemeModeChange={setThemeMode}
          themePalette={themePalette}
          onThemePaletteChange={setThemePalette}
          shortcutValues={shortcutValues}
          onShortcutValuesChange={setShortcutValues}
          onClose={() => setSettingsOpen(false)}
        />
        {sidebarCollapsed && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            className="absolute left-5 bottom-5 z-20 w-9 h-9 rounded-xl bg-white text-klein-500 border border-klein-100 shadow-sm shadow-klein-100/70 flex items-center justify-center hover:bg-klein-50 transition-colors"
            title="展开侧边栏"
            aria-label="展开侧边栏"
          >
            <Menu size={17} />
          </button>
        )}
        <ToastHost />
      </div>
    </div>
  )
}
