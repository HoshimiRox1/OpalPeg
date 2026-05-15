import { useState, useEffect } from 'react'
import { Minus, Square, X } from 'lucide-react'
import appIconTitlebar from '../assets/app-icon/opalpeg-icon-titlebar.png'

export default function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false)

  useEffect(() => {
    window.electronAPI?.onMaximizedChange(setIsMaximized)
  }, [])

  const api = window.electronAPI

  return (
    <div className="drag-region h-9 flex items-center bg-white flex-shrink-0 pl-3">
      <div className="flex items-center gap-2 flex-1">
        <img src={appIconTitlebar} alt="OpalPeg 图标" className="h-5 w-5 flex-shrink-0 select-none" draggable={false} />
        <span className="text-sm font-semibold text-klein-900">OpalPeg</span>
      </div>

      {/* Window Controls - flush to right edge */}
      <div className="no-drag flex items-center">
        <button
          onClick={() => api?.minimize()}
          className="w-11 h-9 flex items-center justify-center text-klein-400 hover:text-klein-600 hover:bg-klein-50 transition-colors"
        >
          <Minus size={14} />
        </button>
        <button
          onClick={() => api?.maximize()}
          className="w-11 h-9 flex items-center justify-center text-klein-400 hover:text-klein-600 hover:bg-klein-50 transition-colors"
        >
          {isMaximized ? (
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3">
              <rect x="3" y="3" width="11" height="11" rx="1" />
              <rect x="0" y="0" width="11" height="11" rx="1" fill="white" />
            </svg>
          ) : (
            <Square size={12} />
          )}
        </button>
        <button
          onClick={() => api?.close()}
          className="w-11 h-9 flex items-center justify-center text-klein-400 hover:text-white hover:bg-red-500 transition-colors"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
