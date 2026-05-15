// 视频笔记面板：承载课程库导航、主页目录卡片、课程文件夹绑定和目录播放页笔记记录
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from 'react'
import { BookOpen, Camera, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Edit3, FileVideo, FolderOpen, LayoutList, Search, Star, Trash2, Upload, X } from 'lucide-react'
import VideoPlayer, { type VideoPlayerHandle } from './VideoPlayer'
import { showToast } from './toast'
import { isShortcutMatch, type ShortcutValues } from '../data/shortcuts'

type VideoNotesNavId = 'library' | 'clips' | 'notes' | 'settings'
type CourseLibraryTab = 'home' | 'catalog'

type BoundCourseFolder = VideoNotesBoundCourseFolder

interface CourseDirectoryCard {
  id: string
  name: string
  videoCount: number
  lastOpened: string
  accentClass?: string
  firstVideo?: SelectedVideoItem
  videos?: SelectedVideoItem[]
}

interface ActiveCourseDirectory extends CourseDirectoryCard {
  path?: string
}

interface VideoNoteEntry {
  id: string
  content: string
  timeSeconds: number
  createdAt: number
  isEditing: boolean
}

type ExportOptionId = 'markdown' | 'pdf' | 'obsidian'

interface CourseDirectorySectionProps {
  title: string
  directories: CourseDirectoryCard[]
  emptyText: string
  onDirectoryOpen: (directory: CourseDirectoryCard) => void
}

interface VideoNotesPanelProps {
  shortcutValues: ShortcutValues
}

const videoNotesNavItems: Array<{ id: VideoNotesNavId; label: string }> = [
  { id: 'library', label: '课程库' },
  { id: 'clips', label: '占位' },
  { id: 'notes', label: '占位' },
  { id: 'settings', label: '占位' },
]

const recentCourseDirectories: CourseDirectoryCard[] = []

const initialBoundCourseFolders: BoundCourseFolder[] = []
const exportOptionItems: Array<{ id: ExportOptionId; label: string }> = [
  { id: 'markdown', label: '导出为 Markdown' },
  { id: 'pdf', label: '导出为 PDF' },
  { id: 'obsidian', label: '导出到 Obsidian' },
]

// 把秒数格式化为播放器时间戳
function formatVideoTimestamp(timeSeconds: number) {
  const safeSeconds = Math.max(Math.floor(timeSeconds), 0)
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const seconds = safeSeconds % 60
  const paddedMinutes = hours > 0 ? `${minutes}`.padStart(2, '0') : `${minutes}`
  const paddedSeconds = `${seconds}`.padStart(2, '0')

  return hours > 0 ? `${hours}:${paddedMinutes}:${paddedSeconds}` : `${paddedMinutes}:${paddedSeconds}`
}

// 过滤 Markdown 链接地址，避免把危险协议写入 href
function getSafeMarkdownHref(href: string) {
  const normalizedHref = href.trim()
  if (/^(https?:\/\/|mailto:|#)/i.test(normalizedHref)) {
    return normalizedHref
  }

  return undefined
}

// 渲染 Markdown 行内样式，避免直接注入 HTML
function renderMarkdownInline(text: string) {
  const inlinePattern = /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g
  const segments = text.split(inlinePattern)

  return segments.map((segment, index) => {
    if (!segment) {
      return null
    }

    if ((segment.startsWith('**') && segment.endsWith('**')) || (segment.startsWith('__') && segment.endsWith('__'))) {
      return <strong key={index}>{segment.slice(2, -2)}</strong>
    }

    if (segment.startsWith('`') && segment.endsWith('`')) {
      return <code key={index}>{segment.slice(1, -1)}</code>
    }

    if (segment.startsWith('~~') && segment.endsWith('~~')) {
      return <del key={index}>{segment.slice(2, -2)}</del>
    }

    if ((segment.startsWith('*') && segment.endsWith('*')) || (segment.startsWith('_') && segment.endsWith('_'))) {
      return <em key={index}>{segment.slice(1, -1)}</em>
    }

    const linkMatch = segment.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (linkMatch) {
      const safeHref = getSafeMarkdownHref(linkMatch[2])
      if (!safeHref) {
        return <span key={index}>{linkMatch[1]}</span>
      }

      return (
        <a key={index} href={safeHref} target="_blank" rel="noreferrer">
          {linkMatch[1]}
        </a>
      )
    }

    return segment
  })
}

// 渲染笔记卡片中的轻量 Markdown 预览
function MarkdownNotePreview({ content }: { content: string }) {
  const lines = content.split(/\r?\n/)
  const renderedBlocks: ReactNode[] = []
  let listItems: string[] = []
  let listType: 'ordered' | 'unordered' = 'unordered'
  let codeLines: string[] = []
  let isCodeBlockOpen = false

  const flushList = () => {
    if (!listItems.length) {
      return
    }

    const ListTag = listType === 'ordered' ? 'ol' : 'ul'
    renderedBlocks.push(
      <ListTag key={`list-${renderedBlocks.length}`}>
        {listItems.map((item, index) => (
          <li key={`${item}-${index}`}>{renderMarkdownInline(item)}</li>
        ))}
      </ListTag>,
    )
    listItems = []
    listType = 'unordered'
  }

  const flushCodeBlock = () => {
    if (!codeLines.length) {
      return
    }

    renderedBlocks.push(
      <pre key={`code-${renderedBlocks.length}`}>
        <code>{codeLines.join('\n')}</code>
      </pre>,
    )
    codeLines = []
  }

  lines.forEach((line) => {
    if (line.trim().startsWith('```')) {
      if (isCodeBlockOpen) {
        flushCodeBlock()
        isCodeBlockOpen = false
      } else {
        flushList()
        isCodeBlockOpen = true
      }
      return
    }

    if (isCodeBlockOpen) {
      codeLines.push(line)
      return
    }

    const trimmedLine = line.trim()
    if (!trimmedLine) {
      flushList()
      return
    }

    if (/^([-*_])\1{2,}$/.test(trimmedLine)) {
      flushList()
      renderedBlocks.push(<hr key={`divider-${renderedBlocks.length}`} />)
      return
    }

    const headingMatch = trimmedLine.match(/^(#{1,3})\s+(.+)$/)
    if (headingMatch) {
      flushList()
      const HeadingTag = `h${headingMatch[1].length + 2}` as 'h3' | 'h4' | 'h5'
      renderedBlocks.push(
        <HeadingTag key={`heading-${renderedBlocks.length}`}>
          {renderMarkdownInline(headingMatch[2])}
        </HeadingTag>,
      )
      return
    }

    const unorderedListMatch = trimmedLine.match(/^[-*+]\s+(.+)$/)
    if (unorderedListMatch) {
      if (listItems.length && listType !== 'unordered') {
        flushList()
      }
      listType = 'unordered'
      listItems.push(unorderedListMatch[1])
      return
    }

    const orderedListMatch = trimmedLine.match(/^\d+[.)]\s+(.+)$/)
    if (orderedListMatch) {
      if (listItems.length && listType !== 'ordered') {
        flushList()
      }
      listType = 'ordered'
      listItems.push(orderedListMatch[1])
      return
    }

    if (trimmedLine.startsWith('> ')) {
      flushList()
      renderedBlocks.push(
        <blockquote key={`quote-${renderedBlocks.length}`}>{renderMarkdownInline(trimmedLine.slice(2))}</blockquote>,
      )
      return
    }

    flushList()
    renderedBlocks.push(
      <p key={`paragraph-${renderedBlocks.length}`}>{renderMarkdownInline(trimmedLine)}</p>,
    )
  })

  flushList()
  if (isCodeBlockOpen || codeLines.length) {
    flushCodeBlock()
  }

  return <div className="markdown-note-preview">{renderedBlocks}</div>
}

// 渲染课程目录卡片预览，优先显示真实首视频缩略图
function CourseDirectoryPreview({ directory }: { directory: CourseDirectoryCard }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const lastPreviewStepRef = useRef(-1)
  const [previewFrameIndex, setPreviewFrameIndex] = useState(0)
  const firstVideo = directory.firstVideo
  const thumbnailSource = directory.firstVideo?.thumbnailDataUrl ?? directory.firstVideo?.thumbnailUrl
  const spriteFrameCount = firstVideo?.previewSpriteFrameCount ?? 0
  const hasPreviewSprite = Boolean(firstVideo?.previewSpriteDataUrl && spriteFrameCount > 1)
  const canScrubPreview = Boolean(firstVideo?.playbackUrl && firstVideo.durationSeconds && firstVideo.durationSeconds > 0)
  const previewStepPixels = 3

  // 根据鼠标横向位置切换预览拼图帧
  const handleSpriteMouseMove = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!hasPreviewSprite) {
      return
    }

    const previewBounds = event.currentTarget.getBoundingClientRect()
    const pointerOffsetX = Math.min(Math.max(event.clientX - previewBounds.left, 0), previewBounds.width)
    const previewStep = Math.round(pointerOffsetX / previewStepPixels)
    const steppedOffsetX = Math.min(previewStep * previewStepPixels, previewBounds.width)
    const pointerRatio = previewBounds.width > 0 ? steppedOffsetX / previewBounds.width : 0
    const nextFrameIndex = Math.min(Math.floor(pointerRatio * spriteFrameCount), spriteFrameCount - 1)

    if (previewStep === lastPreviewStepRef.current) {
      return
    }

    lastPreviewStepRef.current = previewStep
    setPreviewFrameIndex(nextFrameIndex)
  }

  // 鼠标离开预览拼图后回到第一帧
  const handleSpriteMouseLeave = () => {
    lastPreviewStepRef.current = -1
    setPreviewFrameIndex(0)
  }

  // 根据鼠标横向位置切换预览视频时间点
  const handlePreviewMouseMove = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!canScrubPreview || !videoRef.current || !firstVideo?.durationSeconds) {
      return
    }

    const previewBounds = event.currentTarget.getBoundingClientRect()
    const pointerOffsetX = Math.min(Math.max(event.clientX - previewBounds.left, 0), previewBounds.width)
    const previewStep = Math.round(pointerOffsetX / previewStepPixels)

    if (previewStep === lastPreviewStepRef.current) {
      return
    }

    const pointerRatio = previewBounds.width > 0 ? pointerOffsetX / previewBounds.width : 0
    const nextPreviewTime = Math.max(firstVideo.durationSeconds * pointerRatio, 0.05)
    const previewVideo = videoRef.current
    lastPreviewStepRef.current = previewStep

    try {
      if ('fastSeek' in previewVideo && typeof previewVideo.fastSeek === 'function') {
        previewVideo.fastSeek(nextPreviewTime)
      } else {
        previewVideo.currentTime = nextPreviewTime
      }
    } catch {
      lastPreviewStepRef.current = -1
    }
  }

  // 鼠标离开预览区后回到开头
  const handlePreviewMouseLeave = () => {
    if (!videoRef.current) {
      return
    }

    lastPreviewStepRef.current = -1
    try {
      videoRef.current.currentTime = 0
    } catch {
      lastPreviewStepRef.current = -1
    }
  }

  if (hasPreviewSprite && firstVideo?.previewSpriteDataUrl) {
    const backgroundPositionX = spriteFrameCount > 1
      ? `${(previewFrameIndex / (spriteFrameCount - 1)) * 100}%`
      : '0%'

    return (
      <div
        className="relative aspect-video overflow-hidden bg-klein-950"
        onMouseMove={handleSpriteMouseMove}
        onMouseLeave={handleSpriteMouseLeave}
      >
        <div
          className="h-full w-full bg-cover bg-center"
          style={{
            backgroundImage: `url("${firstVideo.previewSpriteDataUrl}")`,
            backgroundSize: `${spriteFrameCount * 100}% 100%`,
            backgroundPosition: `${backgroundPositionX} center`,
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-klein-950/70 to-transparent" />
      </div>
    )
  }

  if (firstVideo?.playbackUrl) {
    return (
      <div
        className="relative aspect-video overflow-hidden bg-klein-950"
        onMouseMove={handlePreviewMouseMove}
        onMouseLeave={handlePreviewMouseLeave}
      >
        <video
          ref={videoRef}
          src={firstVideo.playbackUrl}
          poster={thumbnailSource}
          muted
          playsInline
          preload="auto"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-klein-950/70 to-transparent" />
      </div>
    )
  }

  return (
    <div className="relative aspect-video overflow-hidden bg-klein-950">
      <div className="absolute inset-0 grid grid-cols-6 gap-px opacity-40">
        {Array.from({ length: 18 }).map((_, index) => (
          <span
            key={index}
            className={`${index % 3 === 0 ? directory.accentClass ?? 'bg-klein-500' : 'bg-slate-700'}`}
          />
        ))}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-klein-950/70 to-transparent" />
    </div>
  )
}

// 渲染可横向浏览的课程目录栏
function CourseDirectorySection({ title, directories, emptyText, onDirectoryOpen }: CourseDirectorySectionProps) {
  const directoryListRef = useRef<HTMLDivElement>(null)

  // 横向浏览目录列表
  const handleDirectoryScroll = (direction: 'previous' | 'next') => {
    directoryListRef.current?.scrollBy({
      left: direction === 'next' ? 300 : -300,
      behavior: 'smooth',
    })
  }

  return (
    <section className="min-w-0 space-y-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Clock3 size={17} className="text-klein-500" />
          <h3 className="text-sm font-semibold text-klein-900">{title}</h3>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <span className="hidden text-xs text-klein-300 sm:inline">共 {directories.length} 个目录</span>
          <button
            type="button"
            onClick={() => handleDirectoryScroll('previous')}
            className="h-8 w-8 rounded-full border border-klein-100 bg-white text-klein-400 flex items-center justify-center hover:bg-klein-50 hover:text-klein-600 transition-colors"
            title="浏览前面的目录"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            onClick={() => handleDirectoryScroll('next')}
            className="h-8 w-8 rounded-full border border-klein-100 bg-white text-klein-400 flex items-center justify-center hover:bg-klein-50 hover:text-klein-600 transition-colors"
            title="浏览后续目录"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="max-w-full min-w-0 overflow-hidden">
        {directories.length > 0 ? (
          <div
            ref={directoryListRef}
            className="flex min-w-0 gap-4 overflow-x-auto pb-2 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {directories.map((directory) => (
              <button
                key={directory.id}
                type="button"
                onClick={() => onDirectoryOpen(directory)}
                className="group w-[clamp(13rem,38%,16rem)] flex-shrink-0 overflow-hidden rounded-lg border border-klein-100 bg-white text-left transition-all hover:border-klein-200 hover:bg-klein-50/50"
              >
                <CourseDirectoryPreview directory={directory} />

                <div className="px-4 py-3 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-klein-900">{directory.name}</p>
                    </div>
                    <FolderOpen size={17} className="mt-0.5 flex-shrink-0 text-klein-400 group-hover:text-klein-500" />
                  </div>
                  <div className="flex items-center justify-between text-xs text-klein-300">
                    <span>{directory.videoCount} 个视频</span>
                    <span>{directory.lastOpened}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-klein-100 bg-klein-50/60 px-5 py-8 text-center">
            <FolderOpen size={24} className="mx-auto mb-2 text-klein-300" />
            <p className="text-sm font-semibold text-klein-800">{emptyText}</p>
          </div>
        )}
      </div>
    </section>
  )
}

// 渲染课程目录页左侧悬浮视频列表，右侧承载播放器和笔记编辑区域
function CourseDirectoryWorkspace({
  directory,
  onBackToLibrary,
  shortcutValues,
}: {
  directory: ActiveCourseDirectory
  onBackToLibrary: () => void
  shortcutValues: ShortcutValues
}) {
  const directoryVideos = directory.videos?.length ? directory.videos : directory.firstVideo ? [directory.firstVideo] : []
  const [activeVideoKey, setActiveVideoKey] = useState<string | null>(null)
  const [completedVideoKeys, setCompletedVideoKeys] = useState<Set<string>>(() => new Set())
  const [activeVideoTime, setActiveVideoTime] = useState(0)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteEntries, setNoteEntries] = useState<VideoNoteEntry[]>([])
  const [noteSortDirection, setNoteSortDirection] = useState<'newest-first' | 'oldest-first'>('newest-first')
  const [isCapturingFrame, setIsCapturingFrame] = useState(false)
  const [isExportPanelOpen, setIsExportPanelOpen] = useState(false)
  const [selectedExportOption, setSelectedExportOption] = useState<ExportOptionId | null>(null)
  const videoPlayerRef = useRef<VideoPlayerHandle>(null)
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null)
  const exportPanelRef = useRef<HTMLDivElement>(null)
  const exportOptionButtonRefs = useRef<Record<ExportOptionId, HTMLButtonElement | null>>({
    markdown: null,
    pdf: null,
    obsidian: null,
  })
  const noteEditorRefs = useRef<Record<string, HTMLTextAreaElement | null>>({})
  const hasLoadedVideoNotesRef = useRef(false)
  const shouldRestoreVideoFocusAfterVideoChangeRef = useRef(false)
  const defaultVideoKey = directoryVideos[0]?.filePath ?? directoryVideos[0]?.playbackUrl ?? null
  const selectedVideoKey = activeVideoKey ?? defaultVideoKey
  const activeVideo = directoryVideos.find((video) => (video.filePath ?? video.playbackUrl) === selectedVideoKey) ?? directoryVideos[0]
  const activeVideoIndex = directoryVideos.findIndex((video) => (video.filePath ?? video.playbackUrl) === selectedVideoKey)
  const activeVideoCompleteKey = activeVideo?.filePath ?? activeVideo?.playbackUrl ?? null
  const isActiveVideoCompleted = Boolean(activeVideoCompleteKey && completedVideoKeys.has(activeVideoCompleteKey))
  const canPlayPreviousVideo = activeVideoIndex > 0
  const canPlayNextVideo = activeVideoIndex >= 0 && activeVideoIndex < directoryVideos.length - 1

  useEffect(() => {
    setActiveVideoKey(defaultVideoKey)
  }, [defaultVideoKey, directory.id])

  useEffect(() => {
    setActiveVideoTime(0)
  }, [selectedVideoKey])

  useEffect(() => {
    if (!shouldRestoreVideoFocusAfterVideoChangeRef.current) {
      return
    }

    shouldRestoreVideoFocusAfterVideoChangeRef.current = false
    window.requestAnimationFrame(() => {
      videoPlayerRef.current?.focus()
    })
  }, [selectedVideoKey])

  useEffect(() => {
    let isMounted = true
    hasLoadedVideoNotesRef.current = false

    if (!directory.id || !directory.path || !activeVideo?.filePath) {
      setNoteEntries([])
      hasLoadedVideoNotesRef.current = true
      return () => {
        isMounted = false
      }
    }

    // 切换视频时加载该视频已持久化的笔记
    const loadSavedVideoNotes = async () => {
      try {
        const savedEntries = await window.electronAPI?.loadVideoNotesEntries({
          folderId: directory.id,
          folderPath: directory.path,
          videoFilePath: activeVideo.filePath,
        })

        if (!isMounted) {
          return
        }

        setNoteEntries((savedEntries ?? []).map((entry) => ({
          ...entry,
          isEditing: false,
        })))
      } finally {
        if (isMounted) {
          hasLoadedVideoNotesRef.current = true
        }
      }
    }

    void loadSavedVideoNotes().catch(() => {
      if (isMounted) {
        setNoteEntries([])
        hasLoadedVideoNotesRef.current = true
      }
    })

    return () => {
      isMounted = false
    }
  }, [activeVideo?.filePath, directory.id, directory.path])

  // 切换到相邻课程视频
  const handleVideoStep = (direction: 'previous' | 'next') => {
    const nextIndex = direction === 'previous' ? activeVideoIndex - 1 : activeVideoIndex + 1
    const nextVideo = directoryVideos[nextIndex]
    if (!nextVideo) {
      return
    }

    shouldRestoreVideoFocusAfterVideoChangeRef.current = true
    setActiveVideoKey(nextVideo.filePath ?? nextVideo.playbackUrl ?? null)
  }

  // 标记或取消标记当前视频完成状态
  const handleActiveVideoCompleteToggle = () => {
    if (!activeVideoCompleteKey) {
      return
    }

    setCompletedVideoKeys((currentKeys) => {
      const nextKeys = new Set(currentKeys)
      if (nextKeys.has(activeVideoCompleteKey)) {
        nextKeys.delete(activeVideoCompleteKey)
      } else {
        nextKeys.add(activeVideoCompleteKey)
      }

      return nextKeys
    })
  }

  // 添加当前 Markdown 草稿到本次前端笔记记录
  const handleAddNote = () => {
    const normalizedNote = noteDraft.trim()
    if (!normalizedNote) {
      showToast({ type: 'warning', message: '请先输入笔记内容' })
      return false
    }

    const createdAt = Date.now()

    setNoteEntries((entries) => [
      ...entries,
      {
        id: `${createdAt}-${entries.length}`,
        content: normalizedNote,
        timeSeconds: activeVideoTime,
        createdAt,
        isEditing: false,
      },
    ])
    setNoteDraft('')
    showToast({ type: 'success', message: '笔记已添加' })
    return true
  }

  // 切换单条笔记的源码编辑状态
  const handleNoteEditToggle = (noteId: string) => {
    const targetEntry = noteEntries.find((entry) => entry.id === noteId)
    const willEnterEditing = !targetEntry?.isEditing

    setNoteEntries((entries) =>
      entries.map((entry) => (entry.id === noteId ? { ...entry, isEditing: !entry.isEditing } : entry)),
    )

    window.requestAnimationFrame(() => {
      if (willEnterEditing) {
        noteEditorRefs.current[noteId]?.focus()
        return
      }

      videoPlayerRef.current?.focus()
    })
  }

  // 更新单条笔记的 Markdown 源码内容
  const handleNoteContentChange = (noteId: string, nextContent: string) => {
    setNoteEntries((entries) =>
      entries.map((entry) => (entry.id === noteId ? { ...entry, content: nextContent } : entry)),
    )
  }

  // 删除单条笔记记录
  const handleNoteDelete = (noteId: string) => {
    setNoteEntries((entries) => entries.filter((entry) => entry.id !== noteId))
    window.requestAnimationFrame(() => {
      videoPlayerRef.current?.focus()
    })
  }

  // 点击笔记时间戳时让播放器跳回该时间点并开始播放
  const handleNoteTimestampClick = (timeSeconds: number) => {
    videoPlayerRef.current?.seekTo(timeSeconds, true)
    window.requestAnimationFrame(() => {
      videoPlayerRef.current?.focus()
    })
  }

  // 暂停视频并把光标聚焦到笔记输入框末尾
  const handleFocusNoteInput = () => {
    videoPlayerRef.current?.pause()
    noteTextareaRef.current?.focus()

    const noteLength = noteTextareaRef.current?.value.length ?? 0
    noteTextareaRef.current?.setSelectionRange(noteLength, noteLength)
  }

  // 提交笔记后把焦点还给播放器，便于继续空格/方向键操作
  const handleFocusVideoPlayer = () => {
    videoPlayerRef.current?.focus()
  }

  // 切换导出面板展开状态
  const handleExportPanelToggle = () => {
    setIsExportPanelOpen((current) => {
      const nextOpen = !current

      if (nextOpen) {
        window.requestAnimationFrame(() => {
          exportOptionButtonRefs.current.markdown?.focus()
        })
      }

      return nextOpen
    })
  }

  // 选择当前导出方式，当前只保留前端选中状态
  const handleExportOptionSelect = (optionId: ExportOptionId) => {
    setSelectedExportOption(optionId)
    setIsExportPanelOpen(false)

    if (optionId === 'markdown') {
      if (!activeVideo?.filePath) {
        showToast({ type: 'warning', message: '当前没有可导出的笔记视频' })
        window.requestAnimationFrame(() => {
          videoPlayerRef.current?.focus()
        })
        return
      }

      const exportPromise = window.electronAPI?.exportVideoNotesMarkdown({
        videoFilePath: activeVideo.filePath,
        videoFileName: activeVideo.fileName,
        entries: noteEntries.map(({ id, content, timeSeconds, createdAt }) => ({
          id,
          content,
          timeSeconds,
          createdAt,
        })),
      })

      void exportPromise?.then((result) => {
        if (result?.success) {
          showToast({ type: 'success', message: 'Markdown 笔记导出成功' })
          return
        }

        if (!result?.canceled) {
          showToast({ type: 'error', message: result?.error ?? 'Markdown 笔记导出失败' })
        }
      }).catch(() => {
        showToast({ type: 'error', message: 'Markdown 笔记导出失败' })
      }).finally(() => {
        window.requestAnimationFrame(() => {
          videoPlayerRef.current?.focus()
        })
      })
        return
    }

    window.requestAnimationFrame(() => {
      videoPlayerRef.current?.focus()
    })
  }

  // 配置的添加笔记快捷键会提交草稿；其他 Enter 组合保持 textarea 默认行为
  const handleNoteDraftKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      handleFocusVideoPlayer()
      return
    }

    if (isShortcutMatch(event, shortcutValues.addNote)) {
      event.preventDefault()
      event.stopPropagation()
      if (handleAddNote()) {
        handleFocusVideoPlayer()
      }
    }
  }

  // 截取当前视频帧并写入系统剪贴板
  const handleCaptureCurrentFrame = async () => {
    if (isCapturingFrame) {
      return
    }

    if (!activeVideo?.filePath) {
      showToast({ type: 'warning', message: '当前没有可截图的视频' })
      window.requestAnimationFrame(() => {
        videoPlayerRef.current?.focus()
      })
      return
    }

    setIsCapturingFrame(true)
    try {
      const result = await window.electronAPI?.captureVideoFrameToClipboard({
        inputPath: activeVideo.filePath,
        timeSeconds: activeVideoTime,
      })
      showToast(result?.success
        ? { type: 'success', message: '截图已复制到剪贴板' }
        : { type: 'error', message: result?.error ?? '截图失败' })
    } catch {
      showToast({ type: 'error', message: '截图失败' })
    } finally {
      setIsCapturingFrame(false)
      window.requestAnimationFrame(() => {
        videoPlayerRef.current?.focus()
      })
    }
  }

  useEffect(() => {
    // 绑定目录播放页级快捷键，设置弹窗内的录入行为不触发业务动作
    const handleWorkspaceShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('[data-settings-modal="true"]')) {
        return
      }

      if (isShortcutMatch(event, shortcutValues.addNote)) {
        if (target === noteTextareaRef.current) {
          return
        }

        event.preventDefault()
        if (handleAddNote()) {
          handleFocusVideoPlayer()
        }
        return
      }

      if (isShortcutMatch(event, shortcutValues.captureFrame)) {
        event.preventDefault()
        void handleCaptureCurrentFrame()
        return
      }

      if (isShortcutMatch(event, shortcutValues.toggleComplete)) {
        event.preventDefault()
        handleActiveVideoCompleteToggle()
        return
      }

      if (isShortcutMatch(event, shortcutValues.focusNoteInput)) {
        event.preventDefault()
        handleFocusNoteInput()
      }
    }

    document.addEventListener('keydown', handleWorkspaceShortcut)

    return () => {
      document.removeEventListener('keydown', handleWorkspaceShortcut)
    }
  }, [activeVideo, activeVideoCompleteKey, activeVideoTime, isCapturingFrame, noteDraft, shortcutValues])

  useEffect(() => {
    if (!isExportPanelOpen) {
      return
    }

    // 点击导出面板外部时收起面板
    const handleExportPanelOutsidePointerDown = (event: PointerEvent) => {
      if (!exportPanelRef.current?.contains(event.target as Node)) {
        setIsExportPanelOpen(false)
      }
    }

    document.addEventListener('pointerdown', handleExportPanelOutsidePointerDown)

    return () => {
      document.removeEventListener('pointerdown', handleExportPanelOutsidePointerDown)
    }
  }, [isExportPanelOpen])

  useEffect(() => {
    if (!hasLoadedVideoNotesRef.current || !directory.id || !directory.path || !activeVideo?.filePath) {
      return
    }

    const savePromise = window.electronAPI?.saveVideoNotesEntries({
      folderId: directory.id,
      folderPath: directory.path,
      videoFilePath: activeVideo.filePath,
      entries: noteEntries.map(({ id, content, timeSeconds, createdAt }) => ({
        id,
        content,
        timeSeconds,
        createdAt,
      })),
    })

    void savePromise?.catch(() => undefined)
  }, [activeVideo?.filePath, directory.id, directory.path, noteEntries])

  const sortedNoteEntries = [...noteEntries].sort((firstEntry, secondEntry) => (
    noteSortDirection === 'newest-first'
      ? secondEntry.createdAt - firstEntry.createdAt
      : firstEntry.createdAt - secondEntry.createdAt
  ))

  return (
    <div className="grid min-h-[28rem] min-w-0 grid-cols-1 gap-5 lg:min-h-[calc(100vh-15rem)] lg:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="flex min-h-[28rem] flex-col rounded-xl border border-klein-100 bg-white p-4 shadow-[0_18px_45px_rgba(0,13,51,0.10)] lg:min-h-[calc(100vh-15rem)]">
        <div className="min-w-0 border-b border-klein-50 pb-4">
          <p className="truncate text-xl font-semibold leading-7 text-klein-900">{directory.name}</p>
          <p className="mt-1 text-xs font-medium text-klein-300">{directory.videoCount} 个视频</p>
        </div>

        <div className="mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {directoryVideos.length > 0 ? (
            directoryVideos.map((video, index) => (
              <button
                key={video.filePath ?? video.playbackUrl ?? `${video.fileName}-${index}`}
                type="button"
                onClick={() => setActiveVideoKey(video.filePath ?? video.playbackUrl ?? null)}
                className={`flex w-full min-w-0 items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors
                  ${(video.filePath ?? video.playbackUrl) === selectedVideoKey
                    ? 'border-klein-200 bg-klein-50 text-klein-900'
                    : 'border-transparent bg-klein-50/70 hover:border-klein-100 hover:bg-klein-50'}`}
              >
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-white text-klein-400">
                  <FileVideo size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-klein-800">{video.fileName ?? '未命名视频'}</span>
                </span>
              </button>
            ))
          ) : (
            <div className="rounded-lg border border-dashed border-klein-100 bg-klein-50/60 px-3 py-5 text-center">
              <FileVideo size={20} className="mx-auto mb-2 text-klein-300" />
              <p className="text-xs font-semibold text-klein-500">暂无可显示的视频文件</p>
            </div>
          )}
        </div>
      </aside>

      <section className="min-h-[28rem] min-w-0 space-y-4 lg:min-h-[calc(100vh-15rem)]">
        <div className="min-w-0 rounded-xl border border-klein-100 bg-white px-4 pb-4 pt-1 shadow-sm">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-klein-400 transition-colors hover:bg-klein-50 hover:text-klein-700"
              title="返回课程库"
            >
              <ChevronLeft size={17} />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-klein-900">{activeVideo?.fileName ?? directory.name}</p>
            </div>
          </div>

          <div className="mt-1 min-w-0 rounded-xl bg-klein-950">
            {activeVideo?.playbackUrl ? (
              <div>
                <VideoPlayer ref={videoPlayerRef} playbackUrl={activeVideo.playbackUrl} onCurrentTimeChange={setActiveVideoTime} />
              </div>
            ) : (
              <div className="flex aspect-video min-w-0 items-center justify-center rounded-xl border border-dashed border-klein-100 bg-klein-50/60">
                <div className="text-center">
                  <FileVideo size={26} className="mx-auto mb-2 text-klein-300" />
                  <p className="text-sm font-semibold text-klein-700">暂无可播放视频</p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => handleVideoStep('previous')}
            disabled={!canPlayPreviousVideo}
            className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-klein-100 bg-white px-3 text-sm font-semibold text-klein-500 transition-colors hover:bg-klein-50 hover:text-klein-700 disabled:cursor-not-allowed disabled:opacity-35"
            title="上一个视频"
          >
            <ChevronLeft size={17} />
            <span>上一个</span>
          </button>
          <button
            type="button"
            onClick={handleCaptureCurrentFrame}
            disabled={isCapturingFrame}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-klein-100 bg-white text-klein-400 transition-colors hover:bg-klein-50 hover:text-klein-700 disabled:cursor-not-allowed disabled:opacity-35"
            title="截取当前帧到剪贴板"
          >
            <Camera size={17} />
          </button>
          <button
            type="button"
            onClick={() => {
              handleActiveVideoCompleteToggle()
              handleFocusVideoPlayer()
            }}
            disabled={!activeVideoCompleteKey}
            className={`flex h-9 min-w-0 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35
              ${isActiveVideoCompleted
                ? 'border-emerald-100 bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                : 'border-klein-100 bg-white text-klein-600 hover:bg-klein-50 hover:text-klein-800'}`}
            title={isActiveVideoCompleted ? '取消完成标记' : '标记为完成'}
          >
            <CheckCircle2 size={16} className="flex-shrink-0" />
            <span className="truncate">{isActiveVideoCompleted ? '已完成' : '标记为完成'}</span>
          </button>
          <div ref={exportPanelRef} className="relative">
            <button
              type="button"
              onClick={handleExportPanelToggle}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors
                ${isExportPanelOpen
                  ? 'border-klein-200 bg-klein-50 text-klein-700'
                  : 'border-klein-100 bg-white text-klein-500 hover:bg-klein-50 hover:text-klein-700'}`}
              title="导出"
            >
              <Upload size={16} />
              <span>导出</span>
            </button>

            {isExportPanelOpen ? (
              <div className="absolute right-0 top-[calc(100%+0.5rem)] z-20 w-56 rounded-xl border border-klein-100 bg-white p-3 shadow-[0_18px_45px_rgba(0,13,51,0.12)]">
                <div className="space-y-1">
                  {exportOptionItems.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => handleExportOptionSelect(option.id)}
                      ref={(element) => {
                        exportOptionButtonRefs.current[option.id] = element
                      }}
                      className={`flex w-full items-center rounded-lg px-2 py-2 text-left text-sm font-medium transition-colors
                        ${selectedExportOption === option.id
                          ? 'bg-klein-50 text-klein-700'
                          : 'text-klein-600 hover:bg-klein-50 hover:text-klein-700'}`}
                    >
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => handleVideoStep('next')}
            disabled={!canPlayNextVideo}
            className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-klein-100 bg-white px-3 text-sm font-semibold text-klein-500 transition-colors hover:bg-klein-50 hover:text-klein-700 disabled:cursor-not-allowed disabled:opacity-35"
            title="下一个视频"
          >
            <span>下一个</span>
            <ChevronRight size={17} />
          </button>
        </div>

        <section className="min-w-0 rounded-xl border border-klein-100 bg-white p-4 shadow-sm">
          <div className="flex min-w-0 items-center justify-between gap-3">
            <p className="text-xs font-semibold text-klein-300">笔记记录</p>
            <button
              type="button"
              onClick={() => {
                setNoteSortDirection((direction) => (direction === 'newest-first' ? 'oldest-first' : 'newest-first'))
                window.requestAnimationFrame(() => {
                  noteTextareaRef.current?.focus()
                })
              }}
              className="h-7 flex-shrink-0 rounded-lg border border-klein-100 bg-white px-2.5 text-xs font-semibold text-klein-400 transition-colors hover:bg-klein-50 hover:text-klein-700"
              title="切换笔记添加时间排序方向"
            >
              {noteSortDirection === 'newest-first' ? '添加时间↓' : '添加时间↑'}
            </button>
          </div>
          <textarea
            ref={noteTextareaRef}
            value={noteDraft}
            onChange={(event) => setNoteDraft(event.target.value)}
            onKeyDown={handleNoteDraftKeyDown}
            className="mt-2 min-h-40 w-full resize-y rounded-lg border border-klein-100 bg-klein-50/70 px-3 py-3 text-sm font-medium leading-6 text-klein-800 outline-none transition-colors placeholder:text-klein-300 focus:border-klein-300 focus:bg-white"
            placeholder="在这里输入 Markdown 笔记..."
          />
          <div className="mt-3 flex min-w-0 items-center justify-between gap-3">
            <p className="truncate text-xs text-klein-300">本次已添加 {noteEntries.length} 条笔记</p>
            <button
              type="button"
              onClick={() => {
                if (handleAddNote()) {
                  handleFocusVideoPlayer()
                }
              }}
              className="h-9 flex-shrink-0 rounded-lg bg-klein-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-klein-600"
            >
              添加笔记
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {sortedNoteEntries.map((entry) => (
              <article
                key={entry.id}
                className="min-w-0 rounded-lg border border-klein-100 bg-klein-50/50 px-3 py-3"
              >
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleNoteTimestampClick(entry.timeSeconds)}
                    className="flex h-7 min-w-12 flex-shrink-0 items-center justify-center rounded-md bg-klein-500 px-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-klein-600"
                    title="跳转到这条笔记的时间点播放"
                  >
                    {formatVideoTimestamp(entry.timeSeconds)}
                  </button>
                  <div className="flex flex-shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleNoteEditToggle(entry.id)}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors
                        ${entry.isEditing
                          ? 'border-klein-200 bg-white text-klein-700'
                          : 'border-klein-100 bg-white text-klein-400 hover:bg-klein-50 hover:text-klein-700'}`}
                      title={entry.isEditing ? '完成编辑' : '编辑源码'}
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNoteDelete(entry.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-klein-100 bg-white text-klein-400 transition-colors hover:border-rose-100 hover:bg-rose-50 hover:text-rose-500"
                      title="删除笔记"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {entry.isEditing ? (
                  <textarea
                    ref={(element) => {
                      noteEditorRefs.current[entry.id] = element
                    }}
                    value={entry.content}
                    onChange={(event) => handleNoteContentChange(entry.id, event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.preventDefault()
                        event.stopPropagation()
                        handleFocusVideoPlayer()
                      }
                    }}
                    className="mt-3 min-h-28 w-full resize-y rounded-lg border border-klein-100 bg-white px-3 py-2.5 text-sm font-medium leading-6 text-klein-800 outline-none transition-colors placeholder:text-klein-300 focus:border-klein-300"
                    aria-label="编辑笔记 Markdown 源码"
                  />
                ) : (
                  <div className="mt-3">
                    <MarkdownNotePreview content={entry.content} />
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      </section>
    </div>
  )
}

export default function VideoNotesPanel({ shortcutValues }: VideoNotesPanelProps) {
  const [activeNavId, setActiveNavId] = useState<VideoNotesNavId>('library')
  const [activeLibraryTab, setActiveLibraryTab] = useState<CourseLibraryTab>('home')
  const [activeCourseDirectory, setActiveCourseDirectory] = useState<ActiveCourseDirectory | null>(null)
  const [isTopNavVisible, setIsTopNavVisible] = useState(true)
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isFolderPanelOpen, setIsFolderPanelOpen] = useState(false)
  const [isSelectingCourseFolderPath, setIsSelectingCourseFolderPath] = useState(false)
  const [isGeneratingCoursePreview, setIsGeneratingCoursePreview] = useState(false)
  const [boundCourseFolders, setBoundCourseFolders] = useState<BoundCourseFolder[]>(initialBoundCourseFolders)
  const searchBoxRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const hasLoadedSavedFoldersRef = useRef(false)

  const normalizedSearchQuery = searchQuery.trim().toLowerCase()
  const searchableFolders = boundCourseFolders.filter((folder) => folder.isBound)
  const searchResultFolders = searchableFolders.filter((folder) => {
    if (!normalizedSearchQuery) {
      return true
    }

    return `${folder.name} ${folder.path}`.toLowerCase().includes(normalizedSearchQuery)
  })
  const allCourseFolders = boundCourseFolders.filter((folder) => folder.isBound)

  // 根据滚轮方向显示或隐藏视频笔记顶部导航
  const handleVideoNotesWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (Math.abs(event.deltaY) < 4) {
      return
    }

    setIsTopNavVisible(event.deltaY < 0)
  }

  useEffect(() => {
    if (isSearchOpen) {
      searchInputRef.current?.focus()
    }
  }, [isSearchOpen])

  useEffect(() => {
    let isMounted = true

    // 加载已持久化的课程目录绑定
    const loadSavedCourseFolders = async () => {
      try {
        const savedFolders = await window.electronAPI?.loadVideoNotesFolders()
        if (!isMounted) {
          return
        }

        if (savedFolders?.length) {
          setBoundCourseFolders(savedFolders)
        }
      } finally {
        if (isMounted) {
          hasLoadedSavedFoldersRef.current = true
        }
      }
    }

    void loadSavedCourseFolders().catch(() => undefined)

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (!hasLoadedSavedFoldersRef.current) {
      return
    }

    const savePromise = window.electronAPI?.saveVideoNotesFolders(boundCourseFolders)
    void savePromise?.catch(() => undefined)
  }, [boundCourseFolders])

  useEffect(() => {
    if (!isSearchOpen) {
      return
    }

    // 点击搜索框外部时收起搜索状态
    const handleSearchOutsidePointerDown = (event: PointerEvent) => {
      if (!searchBoxRef.current?.contains(event.target as Node)) {
        handleSearchClose()
      }
    }

    document.addEventListener('pointerdown', handleSearchOutsidePointerDown)

    return () => {
      document.removeEventListener('pointerdown', handleSearchOutsidePointerDown)
    }
  }, [isSearchOpen])

  // 切换视频笔记顶部导航，并退出当前课程目录页
  const handleNavChange = (navId: VideoNotesNavId) => {
    setActiveNavId(navId)
    setActiveCourseDirectory(null)
  }

  // 切换课程库内部主页和目录视图
  const handleLibraryTabChange = (tab: CourseLibraryTab) => {
    setActiveLibraryTab(tab)
    setActiveCourseDirectory(null)
  }

  // 切换搜索输入框展开和收起状态
  const handleSearchToggle = () => {
    if (isSearchOpen) {
      handleSearchClose()
      return
    }

    setIsSearchOpen(true)
  }

  // 收起搜索输入框并清空当前搜索词
  const handleSearchClose = () => {
    setIsSearchOpen(false)
    setSearchQuery('')
  }

  // 控制文件夹绑定抽屉显隐
  const handleFolderPanelChange = (isOpen: boolean) => {
    setIsFolderPanelOpen(isOpen)
  }

  // 进入课程目录对应的视频笔记页，后续在这里承载播放器和笔记布局
  const handleCourseDirectoryOpen = (directory: ActiveCourseDirectory) => {
    setActiveCourseDirectory(directory)
    handleSearchClose()
  }

  // 从目录播放页回到课程库主页
  const handleBackToLibrary = () => {
    setActiveNavId('library')
    setActiveLibraryTab('home')
    setActiveCourseDirectory(null)
  }

  // 切换课程文件夹是否绑定到应用
  const handleFolderBindToggle = (folderId: string) => {
    setBoundCourseFolders((folders) =>
      folders.map((folder) => (folder.id === folderId ? { ...folder, isBound: !folder.isBound } : folder)),
    )
  }

  // 打开系统文件夹选择器并把新目录绑定到课程库
  const handleAddCourseFolder = async () => {
    if (isSelectingCourseFolderPath || isGeneratingCoursePreview) {
      return
    }

    setIsSelectingCourseFolderPath(true)
    try {
      const selectedPath = await window.electronAPI?.selectCourseFolderPath()
      if (!selectedPath || selectedPath.canceled || !selectedPath.folderPath) {
        return
      }

      setIsGeneratingCoursePreview(true)
      const result = await window.electronAPI?.scanCourseFolder(selectedPath.folderPath)
      if (!result || result.canceled || !result.folder) {
        return
      }

      const nextFolder: BoundCourseFolder = {
        id: result.folder.id,
        name: result.folder.name,
        path: result.folder.path,
        videoCount: result.folder.videoCount,
        lastOpened: '刚刚添加',
        isBound: true,
        firstVideo: result.folder.firstVideo,
        videos: result.folder.videos,
        accentClass: 'bg-klein-500',
      }

      setBoundCourseFolders((folders) => [
        nextFolder,
        ...folders.filter((folder) => folder.path !== nextFolder.path),
      ])
      setActiveLibraryTab('home')
      setIsFolderPanelOpen(false)
    } finally {
      setIsSelectingCourseFolderPath(false)
      setIsGeneratingCoursePreview(false)
    }
  }

  return (
    <div
      className="h-full min-h-[34rem] w-full min-w-0 rounded-xl bg-white shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden"
      onWheel={handleVideoNotesWheel}
    >
      <div className={`overflow-hidden border-b transition-[max-height,opacity,border-color] duration-200 ease-out ${
        isTopNavVisible ? 'max-h-24 border-klein-100 opacity-100' : 'max-h-0 border-transparent opacity-0'
      }`}>
        <div className="px-5 py-4">
        <div className="flex max-w-full flex-wrap items-center gap-3">
          {videoNotesNavItems.map((item) => {
            const isActive = item.id === activeNavId

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavChange(item.id)}
                className={`h-11 min-w-24 flex-1 rounded-lg px-4 text-sm font-semibold transition-colors sm:flex-none
                  ${isActive ? 'bg-klein-500 text-white shadow-sm shadow-klein-500/20' : 'bg-klein-50 text-klein-600 hover:bg-klein-100'}`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
        </div>
      </div>

      {activeNavId === 'library' ? (
        <div className="relative min-w-0 px-5 py-5 space-y-5">
          {activeCourseDirectory ? (
            <CourseDirectoryWorkspace
              directory={activeCourseDirectory}
              onBackToLibrary={handleBackToLibrary}
              shortcutValues={shortcutValues}
            />
          ) : (
            <>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-lg border border-klein-100 bg-klein-50 p-1">
                  <button
                    type="button"
                    onClick={() => handleLibraryTabChange('home')}
                    className={`h-9 min-w-20 rounded-md px-4 text-sm font-semibold transition-colors
                      ${activeLibraryTab === 'home' ? 'bg-white text-klein-800 shadow-sm' : 'text-klein-400 hover:text-klein-700'}`}
                  >
                    主页
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLibraryTabChange('catalog')}
                    className={`h-9 min-w-20 rounded-md px-4 text-sm font-semibold transition-colors
                      ${activeLibraryTab === 'catalog' ? 'bg-white text-klein-800 shadow-sm' : 'text-klein-400 hover:text-klein-700'}`}
                  >
                    目录
                  </button>
                </div>

                <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:flex-none">
                  <div
                    ref={searchBoxRef}
                    className={`flex h-9 min-w-0 items-center overflow-hidden rounded-lg border border-klein-100 bg-white text-klein-500 transition-[width,border-color,box-shadow] duration-200
                      ${isSearchOpen ? 'w-full shadow-sm shadow-klein-100 sm:w-64' : 'w-9'}`}
                  >
                    <button
                      type="button"
                      onClick={handleSearchToggle}
                      className="flex h-9 w-9 flex-shrink-0 items-center justify-center text-klein-400 transition-colors hover:bg-klein-50 hover:text-klein-600"
                      title="搜索已绑定文件夹"
                    >
                      <Search size={16} />
                    </button>
                    <input
                      ref={searchInputRef}
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          handleSearchClose()
                        }
                      }}
                      className={`h-full min-w-0 flex-1 bg-transparent pr-2 text-sm font-medium text-klein-800 outline-none placeholder:text-klein-300
                        ${isSearchOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
                      placeholder="搜索已绑定文件夹"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleFolderPanelChange(true)}
                    className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-klein-100 bg-white text-klein-400 transition-colors hover:bg-klein-50 hover:text-klein-600"
                    title="管理绑定文件夹"
                  >
                    <FolderOpen size={16} />
                  </button>
                </div>
              </div>

              {activeLibraryTab === 'home' ? (
                isSearchOpen ? (
                  <section className="min-w-0 space-y-3">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <Clock3 size={17} className="text-klein-500" />
                        <h3 className="text-sm font-semibold text-klein-900">搜索结果</h3>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-2">
                        <span className="hidden text-xs text-klein-300 sm:inline">共 {searchResultFolders.length} 个目录</span>
                        <button
                          type="button"
                          onClick={handleSearchClose}
                          className="h-8 rounded-full border border-klein-100 bg-white px-3 text-xs font-semibold text-klein-400 transition-colors hover:bg-klein-50 hover:text-klein-600"
                        >
                          取消
                        </button>
                      </div>
                    </div>

                    <div className="max-w-full min-w-0 overflow-hidden">
                      <div className="grid gap-3 sm:grid-cols-2">
                        {searchResultFolders.map((folder) => (
                          <button
                            key={folder.id}
                            type="button"
                            onClick={() => handleCourseDirectoryOpen(folder)}
                            className="min-w-0 rounded-lg border border-klein-100 bg-white px-4 py-3 text-left transition-colors hover:border-klein-200 hover:bg-klein-50/60"
                          >
                            <div className="flex min-w-0 items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-klein-900">{folder.name}</p>
                                <p className="mt-1 truncate text-xs text-klein-300">{folder.path}</p>
                              </div>
                              <FolderOpen size={17} className="mt-0.5 flex-shrink-0 text-klein-400" />
                            </div>
                            <div className="mt-3 flex items-center justify-between text-xs text-klein-300">
                              <span>{folder.videoCount} 个视频</span>
                              <span>{folder.lastOpened}</span>
                            </div>
                          </button>
                        ))}
                        {searchResultFolders.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-klein-100 bg-klein-50/60 px-5 py-8 text-center sm:col-span-2">
                            <Search size={24} className="mx-auto mb-2 text-klein-300" />
                            <p className="text-sm font-semibold text-klein-800">没有匹配的已绑定文件夹</p>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </section>
                ) : (
                  <div className="min-w-0 space-y-5">
                    <CourseDirectorySection
                      title="最近"
                      directories={recentCourseDirectories}
                      emptyText="暂无最近打开的课程目录"
                      onDirectoryOpen={handleCourseDirectoryOpen}
                    />
                    <CourseDirectorySection
                      title="所有"
                      directories={allCourseFolders}
                      emptyText="还没有绑定课程文件夹"
                      onDirectoryOpen={handleCourseDirectoryOpen}
                    />
                  </div>
                )
              ) : (
                <div className="rounded-lg border border-klein-100 bg-klein-50/70 px-5 py-12 text-center">
                  <LayoutList size={30} className="mx-auto mb-3 text-klein-400" />
                  <p className="text-sm font-semibold text-klein-800">目录视图占位</p>
                </div>
              )}
            </>
          )}

          <div
            className={`fixed inset-x-0 bottom-0 top-4 z-50 overflow-hidden transition-opacity duration-200
              ${isFolderPanelOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'}`}
            onClick={() => handleFolderPanelChange(false)}
          >
            <div className="absolute inset-0 bg-klein-950/10" />
            <aside
              className={`absolute bottom-0 right-0 top-0 flex w-[min(25rem,calc(100%-1.5rem))] flex-col border-l border-klein-100 bg-white shadow-[-16px_0_32px_rgba(0,13,51,0.12)] transition-transform duration-300 ease-out
                ${isFolderPanelOpen ? 'translate-x-0' : 'translate-x-full'}`}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="relative z-30 flex items-center justify-between border-b border-klein-100 bg-white px-5 py-4">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-klein-900">绑定文件夹</h3>
                  <p className="mt-1 text-xs text-klein-300">管理课程库可搜索的本地目录</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleFolderPanelChange(false)}
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-klein-300 transition-colors hover:bg-klein-50 hover:text-klein-600"
                  title="关闭"
                >
                  <X size={17} />
                </button>
              </div>

              {isGeneratingCoursePreview ? (
                <div className="pointer-events-none absolute inset-x-0 bottom-[4.25rem] top-[4.25rem] z-20 flex items-end bg-white/80 px-5 py-4 backdrop-blur-[1px]">
                  <div className="w-full rounded-lg border border-klein-100 bg-white px-4 py-3 shadow-sm">
                    <p className="text-xs font-semibold text-klein-800">正在读取文件夹并生成预览</p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-klein-50">
                      <div className="h-full w-1/3 rounded-full bg-klein-500 animate-[course-preview-loading_1s_ease-in-out_infinite]" />
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {boundCourseFolders.map((folder) => (
                  <label
                    key={folder.id}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border border-klein-100 bg-white px-4 py-3 transition-colors hover:border-klein-200 hover:bg-klein-50/60"
                  >
                    <input
                      type="checkbox"
                      checked={folder.isBound}
                      onChange={() => handleFolderBindToggle(folder.id)}
                      className="mt-1 h-4 w-4 rounded border-klein-200 text-klein-500 accent-klein-500"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-klein-900">{folder.name}</span>
                      <span className="mt-1 block truncate text-xs text-klein-300">{folder.path}</span>
                      <span className="mt-2 block text-xs text-klein-300">{folder.videoCount} 个视频</span>
                    </span>
                  </label>
                ))}
              </div>

              <div className="relative z-30 border-t border-klein-100 bg-white px-5 py-4">
                <button
                  type="button"
                  onClick={handleAddCourseFolder}
                  disabled={isSelectingCourseFolderPath || isGeneratingCoursePreview}
                  className="inline-flex h-9 items-center rounded-lg bg-klein-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-klein-600 disabled:cursor-not-allowed disabled:bg-klein-300"
                >
                  {isSelectingCourseFolderPath ? '等待选择文件夹' : isGeneratingCoursePreview ? '正在生成预览' : '+新增文件夹'}
                </button>
              </div>
            </aside>
          </div>
        </div>
      ) : (
        <div className="px-5 py-16 text-center">
          <BookOpen size={30} className="mx-auto mb-3 text-klein-400" />
          <p className="text-sm font-semibold text-klein-800">顶部导航占位</p>
          <p className="mt-1 text-xs text-klein-300">当前占位：{videoNotesNavItems.find((item) => item.id === activeNavId)?.label}</p>
          <Star size={16} className="mx-auto mt-4 text-klein-300" />
        </div>
      )}
    </div>
  )
}
