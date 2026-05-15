# ffempegGui

## 打包便携版 EXE / 解包发布 ZIP

这个项目现在支持直接打出 Windows 便携版 `.exe`，并把解包目录版压成可发布的 `.zip`。

## 应用图标

应用图标现在统一使用仓库根目录图片 `菲比啾比.png` 生成的一套透明底图标资源：

- 前端标题栏左上角图标：`src/assets/app-icon/opalpeg-icon-titlebar.png`
- 侧边栏 Logo：`src/assets/app-icon/opalpeg-icon-sidebar.png`
- Windows 可执行文件 / 任务栏图标：`build/icons/opalpeg-icon.ico`
- 主图标母版：`src/assets/app-icon/opalpeg-icon-master.png`

### 1. 先安装依赖

```powershell
npm install
```

### 2. 执行打包命令

```powershell
npm run build:portable
```

这条命令会做三件事：

1. 编译 Electron 主进程代码
2. 构建前端静态资源（保留现有 `dist/` 目录中的其他打包产物，避免 Windows 文件锁导致失败）
3. 使用 `electron-builder` 打包 Windows 便携版 `.exe`
4. 把项目根目录下的 `ffmpeg.exe` 一起拷贝进 Windows 打包产物目录，保证解压后开箱即用

### 3. 执行解包版 ZIP 发布命令

```powershell
npm run build:release-zip
```

这条命令会先执行 `npm run build:portable`，然后把 `portable-dist/win-unpacked/` 压缩成 release 用的 zip。

### 4. 打包产物位置

- 单文件便携版：
  `portable-dist/ffmpeg-gui 1.0.0.exe`
- 解包目录版：
  `portable-dist/win-unpacked/ffmpeg-gui.exe`
- 解包目录内置 FFmpeg：
  `portable-dist/win-unpacked/ffmpeg.exe`
- release 发布 zip：
  `release/OpalPeg-v1.0.0-win-unpacked.zip`

解包目录版会优先使用同目录内置的 `ffmpeg.exe`；如果用户自己在设置页配置了其他目录，则优先使用用户配置。

## 注意事项

- 项目目录下需要有 `ffmpeg.exe`，打包时会把它复制到 Windows 产物目录里。
- 首次执行 `npm run build:portable` 时，如果本机没有缓存过 `electron-builder`，npm 会自动下载它。
- 当前打包命令关闭了签名自动发现和可执行文件编辑步骤，这是为了绕过当前 Windows 环境下的符号链接权限问题。
- `portable-dist/` 已加入 `.gitignore`，打包产物默认不会被 Git 跟踪。
- `release/` 已加入 `.gitignore`，生成的发布 zip 默认不会被 Git 跟踪。
