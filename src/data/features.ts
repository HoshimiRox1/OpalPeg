import {
  Scissors,
  FileText,
  FileDown,
  Repeat,
  Music,
  Combine,
  Camera,
  ImagePlay,
  Gauge,
  Subtitles,
  AudioWaveform,
  Crop,
  RotateCw,
  Merge,
  Sparkles,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react'

export interface Feature {
  id: string
  name: string
  nameEn: string
  description: string
  icon: LucideIcon
}

export const features: Feature[] = [
  {
    id: 'video-notes',
    name: '视频笔记',
    nameEn: 'Video Notes',
    description: '为视频整理片段备注、观察记录和处理思路',
    icon: FileText,
  },
  {
    id: 'cut',
    name: '视频剪切',
    nameEn: 'Cut Video',
    description: '剪切视频片段，截取你想要的精华部分',
    icon: Scissors,
  },
  {
    id: 'compress',
    name: '视频压缩',
    nameEn: 'Compress',
    description: '压缩视频文件大小，便于存储和分享',
    icon: Gauge,
  },
  {
    id: 'enhance',
    name: '画质增强',
    nameEn: 'Enhance',
    description: '通过降噪、锐化、调色和高质量重编码改善视频观感',
    icon: Sparkles,
  },
  {
    id: 'ai-upscale',
    name: 'AI超分',
    nameEn: 'AI Upscale',
    description: '预留 AI 超分流程，用模型将低清视频放大并补充细节',
    icon: WandSparkles,
  },
  {
    id: 'merge',
    name: '视频合并',
    nameEn: 'Merge Videos',
    description: '将多个视频片段合并为一个完整的视频',
    icon: Combine,
  },
  {
    id: 'convert',
    name: '格式转换',
    nameEn: 'Format Convert',
    description: '在各种视频/音频格式之间自由转换',
    icon: Repeat,
  },
  {
    id: 'extract-audio',
    name: '提取音频',
    nameEn: 'Extract Audio',
    description: '从视频中提取音频轨道，保存为 MP3 等格式',
    icon: Music,
  },
  {
    id: 'screenshot',
    name: '视频截图',
    nameEn: 'Screenshot',
    description: '从视频中截取精彩瞬间，保存为高清图片',
    icon: Camera,
  },
  {
    id: 'gif',
    name: 'GIF 制作',
    nameEn: 'Make GIF',
    description: '将视频片段转换为动态 GIF 图片',
    icon: ImagePlay,
  },
  {
    id: 'speed',
    name: '视频变速',
    nameEn: 'Speed Control',
    description: '调整视频播放速度，制作快进或慢动作效果',
    icon: Gauge,
  },
  {
    id: 'subtitle',
    name: '添加字幕',
    nameEn: 'Add Subtitles',
    description: '为视频嵌入 SRT/ASS 字幕文件',
    icon: Subtitles,
  },
  {
    id: 'video-to-audio',
    name: '视频转音频',
    nameEn: 'Video to Audio',
    description: '将视频转换为纯音频文件，保留原有音质',
    icon: AudioWaveform,
  },
  {
    id: 'crop',
    name: '视频裁剪',
    nameEn: 'Crop Video',
    description: '裁剪视频画面尺寸，去除不需要的边缘',
    icon: Crop,
  },
  {
    id: 'rotate',
    name: '视频旋转',
    nameEn: 'Rotate Video',
    description: '旋转视频画面方向，修正拍摄角度',
    icon: RotateCw,
  },
  {
    id: 'watermark',
    name: '添加水印',
    nameEn: 'Add Watermark',
    description: '为视频添加图片或文字水印',
    icon: Merge,
  },
]
