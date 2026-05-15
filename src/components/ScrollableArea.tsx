// 通用滚动容器：滚动时显示胶囊滚动条，停止后淡出隐藏
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  className?: string
  contentClassName?: string
  children: ReactNode
}

type ScrollState = 'idle' | 'active' | 'fading'

const TRACK_INSET = 10
const MIN_THUMB_HEIGHT = 28
const THUMB_SCALE = 0.86

interface ThumbMetrics {
  top: number
  height: number
  visible: boolean
}

export default function ScrollableArea({ className = '', contentClassName = '', children }: Props) {
  const [scrollState, setScrollState] = useState<ScrollState>('idle')
  const [thumb, setThumb] = useState<ThumbMetrics>({ top: 0, height: 0, visible: false })
  const viewportRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const fadeTimer = useRef<ReturnType<typeof setTimeout>>()
  const idleTimer = useRef<ReturnType<typeof setTimeout>>()

  // 根据真实滚动位置计算自绘胶囊的位置和高度
  const updateThumb = useCallback(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const { clientHeight, scrollHeight, scrollTop } = viewport
    if (scrollHeight <= clientHeight) {
      setThumb({ top: 0, height: 0, visible: false })
      return
    }

    const trackHeight = Math.max(0, clientHeight - TRACK_INSET * 2)
    const height = Math.max(
      MIN_THUMB_HEIGHT,
      Math.round((clientHeight / scrollHeight) * trackHeight * THUMB_SCALE),
    )
    const maxTop = Math.max(0, trackHeight - height)
    const top = TRACK_INSET + Math.round((scrollTop / (scrollHeight - clientHeight)) * maxTop)

    setThumb({ top, height, visible: true })
  }, [])

  // 响应滚动事件，先显示滚动条，再在滚动结束后进入 1s 淡出
  const handleScroll = () => {
    updateThumb()
    setScrollState('active')
    clearTimeout(fadeTimer.current)
    clearTimeout(idleTimer.current)

    fadeTimer.current = setTimeout(() => {
      setScrollState('fading')
      idleTimer.current = setTimeout(() => setScrollState('idle'), 1000)
    }, 160)
  }

  useEffect(() => {
    updateThumb()

    const viewport = viewportRef.current
    const content = contentRef.current
    const resizeObserver = new ResizeObserver(updateThumb)

    if (viewport) resizeObserver.observe(viewport)
    if (content) resizeObserver.observe(content)

    return () => {
      clearTimeout(fadeTimer.current)
      clearTimeout(idleTimer.current)
      resizeObserver.disconnect()
    }
  }, [updateThumb])

  return (
    <div className={`scrollable-shell scrollbar-${scrollState} ${className}`}>
      <div ref={viewportRef} className="scrollable-viewport" onScroll={handleScroll}>
        <div ref={contentRef} className={contentClassName}>
          {children}
        </div>
      </div>
      {thumb.visible && (
        <div
          className="scrollbar-capsule"
          style={{ height: `${thumb.height}px`, transform: `translateY(${thumb.top}px)` }}
        />
      )}
    </div>
  )
}
