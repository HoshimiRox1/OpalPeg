import ScrollableArea from './ScrollableArea'
import { features, type Feature } from '../data/features'
import { Menu, Settings } from 'lucide-react'
import appIconSidebar from '../assets/app-icon/opalpeg-icon-sidebar.png'

interface SidebarProps {
  activeId: string
  onSelect: (feature: Feature) => void
  ffmpegReady: boolean
  collapsed: boolean
  onToggleCollapsed: () => void
  onOpenSettings: () => void
}

// 侧边栏组件：承载功能导航、状态栏和设置入口
export default function Sidebar({
  activeId,
  onSelect,
  ffmpegReady,
  collapsed,
  onToggleCollapsed,
  onOpenSettings,
}: SidebarProps) {
  return (
    <aside className={`flex-shrink-0 overflow-hidden bg-white transition-[width] duration-300 ease-in-out ${
      collapsed ? 'w-0' : 'w-[200px]'
    }`}>
      <div className={`w-[200px] h-full flex flex-col bg-white transition-transform duration-300 ease-in-out ${
        collapsed ? '-translate-x-full' : 'translate-x-0'
      }`}>
      {/* Logo Header */}
      <div className="flex-shrink-0 px-5 pt-5 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-klein-50 flex items-center justify-center ring-1 ring-klein-100 shadow-md shadow-klein-500/10">
            <img src={appIconSidebar} alt="OpalPeg 图标" className="h-9 w-9 select-none" draggable={false} />
          </div>
          <div>
            <h1 className="text-base font-semibold text-klein-900 leading-tight">OpalPeg</h1>
            <p className="text-[11px] text-klein-400 font-medium">视频处理工具</p>
          </div>
        </div>
      </div>

      {/* Feature List */}
      <ScrollableArea className="flex-1" contentClassName="px-3 space-y-0.5">
        {features.map((feature) => {
          const Icon = feature.icon
          const isActive = feature.id === activeId

          return (
            <button
              key={feature.id}
              onClick={() => onSelect(feature)}
              className={`
                w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left
                transition-all duration-200 group
                ${isActive
                  ? 'bg-klein-500 text-white shadow-sm shadow-klein-500/20'
                  : 'text-klein-600/70 hover:bg-klein-50 hover:text-klein-700'
                }
              `}
            >
              <Icon
                size={18}
                className={`
                  flex-shrink-0 transition-transform duration-200
                  ${isActive ? 'text-white' : 'text-klein-300 group-hover:text-klein-500'}
                  ${isActive ? 'group-hover:scale-110' : ''}
                `}
              />
              <div className="min-w-0 flex-1">
                <div className={`
                  text-sm font-medium leading-tight
                  ${isActive ? 'text-white' : 'text-klein-800'}
                `}>
                  {feature.name}
                </div>
                <div className={`
                  text-[11px] leading-tight mt-0.5
                  ${isActive ? 'text-klein-200' : 'text-klein-400'}
                `}>
                  {feature.nameEn}
                </div>
              </div>
            </button>
          )
        })}
      </ScrollableArea>

      {/* Status Footer */}
      <div className="flex-shrink-0 px-5 pt-7 pb-5">
        <div className="flex items-center gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 text-xs text-klein-400">
            <div className={`w-1.5 h-1.5 rounded-full shadow-sm flex-shrink-0 ${
              ffmpegReady ? 'bg-emerald-500 shadow-emerald-200' : 'bg-red-500 shadow-red-200'
            }`} />
            <span className="tracking-wide truncate">FFmpeg</span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-8 h-8 rounded-lg text-klein-400 hover:text-klein-600 hover:bg-klein-50 flex items-center justify-center transition-colors"
            title="设置"
            aria-label="设置"
          >
            <Settings size={16} />
          </button>
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="w-8 h-8 rounded-lg text-klein-400 hover:text-klein-600 hover:bg-klein-50 flex items-center justify-center transition-colors"
            title="收起侧边栏"
            aria-label="收起侧边栏"
          >
            <Menu size={17} />
          </button>
        </div>
        </div>
      </div>
    </aside>
  )
}
