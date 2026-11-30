# Changelog

All notable changes to **MarkTextPro** are documented in this file.

## [1.3.8] - 2026-11-30

### 🐛 缺陷修复与体验优化（Bug Fixes & Improvements）
- **SSH 终端输入、换行与粘贴修复**：
  - 修复 SSH/2FA 握手期间早期 `resize` 丢失导致远端 PTY 长期卡在 `80×24`、重连未复用真实行列数及连接建立后未重同步尺寸的问题；
  - 仅为 `serial` / `rawSocket` 非 PTY 会话保留 `convertEol`，为 `ssh` 与 `telnet` 关闭 `convertEol` 防止将远端裸 `\n` 误转成 `\r\n` 破坏长命令换行与光标编辑；
  - 将快捷键与右键菜单粘贴统一改为 `term.paste(text)`，完整支持 Bracketed Paste 与换行规范化；
  - 将终端容器内边距移至外层容器，避免 `FitAddon` 计算列宽时因未扣除 padding 多算列数导致右缘截断。
- **ZMODEM (`sz`/`rz`) 中止与大文件传输、UTF-8 及快捷键修复**：
  - 修复 `sz` 下载期间按 `Ctrl+C`（及协议报错）导致在途二进制数据灌入终端引发满屏乱码、卡死输入/退出的问题：中止后立即销毁写入流与挂起会话、重建 `Sentry`、启用在途二进制排空保护并在收敛后复位终端状态并刷新 Shell 提示符；
  - 修复 `rz` 上传同步读入全量文件及微任务死锁事件循环问题，改为 8KB 流式分块上传并响应 `Ctrl+C` 即时中止；
  - 采用有状态 `StringDecoder('utf8')` 解码，消除多字节中文跨 SSH 数据包分片导致的替换字符（`U+FFFD`）乱码；
  - 将 `Ctrl+W`、`Ctrl+P`、`Ctrl+N`、`Ctrl+[`、`Ctrl+]`、`Ctrl+I`、`Ctrl+M` 加入终端快捷键白名单，并补充 Telnet `NAWS` 窗口尺寸协商。

## [1.3.7] - 2026-11-30

### ✨ 新功能（New Features）
- **MarkShare 局域网近场点对点加密快传**：
  - 同局域网基于 UDP / mDNS 自动发现设备（采用 `deviceId:appType` 隔离与 `Ev1:` 加密持久化，避免同机双开或多网卡冲突），支持从访达/桌面或侧边栏拖拽文件与文件夹至底部**悬浮投放雷达**（覆盖 **Markdown、Draw.io、GeoGebra、MindMap、PDF、KDBX、终端、GitHub 工作区与欢迎页** 全页面场景），也支持在侧边栏右键菜单向**单台或多台**设备群发；全程采用 X25519 + HKDF-SHA256 + AES-256-GCM 端到端加密与 4 位安全校验码（SAS）核验，提供 60 秒等待确认超时保护，确认后支持无限时大文件与多层文件夹传输。
  - **跨应用无缝互通与交互打磨**：支持 `MarkTextPro` 与 `MarkNotePro` 相互发现并加密互传；收发记录按会话（`offerId`）合并展示文件/文件夹数量并支持「打开目录」定位；侧边栏新增使用提示卡片，投放雷达支持自适应列宽/高度、正圆图标锁定、拖拽上下边缘热区平滑自动滚动与横向零溢出防御。
- **LAN Share 局域网网页共享**：
  - 支持本地文件夹与文档一键开启局域网共享并生成标准二维码，内置「无密码快速分享」模式、密码保护及完整 GFM Markdown 在线阅读器（支持任务列表与表格），清晰区分「我的分享 / 他人分享」权限，并清理重复侧边栏区域。
- **统一目录结构、重名冲突策略与工作区迁移合并**：
  - `LAN Share` 与 `MarkShare` 接收端统一提供“**目录结构**（保留路径信息 [默认] / 所有文件放在一个文件夹）”与“**重名冲突**（自动重命名 / 跳过 / 覆盖）”策略并结合目标路径实时预览冲突数量（采用 `.tmp.<hex>.part` 原子写入）；修复分享文件夹层级压平问题并自动归档（默认接收目录文件夹归入 `Dump/Folders`，单文件归入 `Dump/Downloads`）。
  - 升级「切换工作区」统一弹窗（同屏展示当前/Git/历史工作区、键盘上下键/回车操作、`已被删除`路径自动重建、仅删历史记录不删磁盘）；工作区自动/手动迁移支持「不迁移 / 自动重命名 / 跳过 / 覆盖」策略（`Attachments/` 始终直接合并覆盖免误报）。

### 🐛 缺陷修复与体验优化（Bug Fixes & Improvements）
- **全平台自动更新多架构清单合并修复**：
  - 修复 GitHub Release 发布流水线合并产物时同名 `latest-mac.yml` / `latest.yml` 互相覆盖导致 Apple Silicon Mac 在线更新误拉取 Intel（`x64`）包的问题；现已完整合并并严格校验输出全架构更新清单，确保 ARM64（M 系列）与 Intel（`x64`）设备均获取对应原生架构安装包。
- **macOS 原生截图与全屏浮窗全面修复**：
  - 彻底解决拖拽文件期间触发截图热键导致工具栏失灵、屏幕被遮罩冻结且 `ESC` 无法退出的冲突问题（移除 `CGShieldingWindowLevel()` 遮罩锁定、等待鼠标左键释放后再激活窗口、补充 `HoverButton` 首次点击响应、`ESC` 全局与局部兜底退出、Space 切换自动关闭及同步隐藏 MarkShare 雷达）。
  - 支持可见窗口智能高亮吸附与 4px 平滑转框选、双行自适应智能工具栏（避让屏幕底边与刘海安全区、支持拖拽）、消除初始揭示黑屏闪屏并保留源色彩空间，修复底部命中偏移与 Pin 释放崩溃。
  - 修复 macOS 原生全屏模式下 `MarkShareHudOverlay` 被系统横向拉伸的问题（启用 `type: 'panel'` 并锁定窗口最小/最大尺寸）。
- **GitHub 视图、Draw.io 与 11 国多语言完善**：
  - 修复 GitHub 视图下切换/迁移工作区弹窗遮挡、Toast 截断、设置为工作区确认切换与摘要/描述框编辑快捷键路由；偏好设置重选工作区后即时切换刷新（支持 `forceReload`）；修复 Draw.io 手动/自动保存丢失文本选区与光标位置问题；修复二维码复制按钮残留高亮。
  - 补全 `LAN Share` 与 `MarkShare` 在 `de / es / fr / it / ja / ko / pt / tr` 中的全部 266 个键值，并将主进程弹窗、通知、HUD 与 Web 阅读页接入 11 国动态本地化。

### 📚 文档与展示（Documentation）
- 明确中英文 README 及简介产品定位（**MarkTextPro：本地开放式文档** / **MarkNotePro：本地结构化笔记**），更新 27 帧全功能演示 GIF（纳入 MarkShare 拖拽雷达与接收确认界面）及最新双产品视图对比截图，并清理非公开网盘链接。

## [1.3.1] - 2026-11-23

### ✨ Features & Improvements
- **KDBX 密码库**：新增自动锁定倒计时显示，并支持主密码中的特殊字符。

### 🐛 Bug Fixes
- **文件标签页**：修复 MarkTextPro 顶部标签页未完整显示带扩展名文件名的问题。
- **KDBX 密码库**：在解锁时快照固定自动锁定超时时长，防止会话期间修改偏好设置意外延长已解锁会话。
- **桌面贴图 / Mermaid**：修复 macOS 下 Mermaid 图表弹出贴图失败的问题。

## [1.3.0] - 2026-11-20

### 🐛 Bug Fixes & Security
- **GitHub 认证**：启用独立的 MarkTextPro GitHub OAuth 应用及专属回调协议（`marktextpro-github-auth://`），修复内置 Git 登录授权问题。

## [1.2.9] - 2026-11-20

### ✨ Features & Improvements
- **Markdown 编辑器**：支持有序列表换行自动延续编号，并支持自定义起始序号重启编号。

## [1.2.8] - 2026-11-18

### 🐛 Bug Fixes
- **终端与 SSH**：修复 Windows 和 Linux 下的终端重复粘贴问题，恢复粘贴功能并将终端快捷键限制在终端聚焦状态下触发；为 Electron SSH 连接补充 `chacha20-poly1305` 加密算法回退兼容。
- **KDBX 密码库**：修复右键上下文菜单超出视口边界问题，并适配动态传送菜单的主题文字颜色。
- **视图快捷键**：修复 `Command+K` 触发 `toggleLayout` 在打包时被 Tree-Shaking 移除的问题。

## [1.2.7] - 2026-11-08

### ✨ Features & Improvements
- **图片悬停快捷贴图**：支持正文行内图片悬停直接弹出贴图按钮（样式与 Mermaid 保持一致），支持脱离编辑工具栏自动追踪以及将贴图保存至工作区附件目录。

### 🐛 Bug Fixes
- **跨屏与输入体验**：修复全屏模式下跨 Space 切换与交通灯按钮丢失问题，确保输入法（IME）候选词与批注点击停留在当前桌面空间；修复行内图片 `eventCenter` 引用问题。
- **贴图样式与剪贴板**：适配水印颜色与主题样式，修复浅色模式下标签缺口与文字颜色，编辑态标签文本同步应用所选色值，并在工具栏色块增加勾选状态标识；修复剪贴板历史“清空全部”确认按钮默认红色背景。

## [1.2.6] - 2026-11-03

### ✨ Features & Improvements
- **截图、桌面贴图与剪贴板历史**：完整迁移集成屏幕截图、桌面贴图（Pin）与剪贴板历史能力（在热点与通道优先级上礼让 MarkNotePro）。
- **macOS 权限与签名**：完善 macOS Entitlements 与屏幕录制/辅助功能权限描述，采用稳定 Designated Requirement 签名保留 TCC 永久授权并消除重叠权限弹窗。

### 🐛 Bug Fixes
- **窗口焦点与多屏体验**：恢复 macOS 活动窗口完整焦点、消除失焦闪烁并修复 Dock 激活响应；防止辅助窗口（截图/贴图/剪贴板）关闭或复制时误切换桌面空间；修复设置面板异常与 Windows 下贴图光标不可见、底部边框裁剪问题。

## [1.2.4] - 2026-10-20

### ✨ Features & Improvements
- **Mermaid 与排版**：支持 Mermaid 图表拖拽平移与缩放，优化编辑器响应式排版宽度。
- **发布流程**：精简并规范双语 Release 说明模板。

## [1.2.3] - 2026-10-16

### ✨ Features & Improvements
- **界面交互**：优化 Git 视图顶部工具栏工作区动态提示，并恢复上栏搜索按钮 Tooltip。
- **自动化同步与文档**：新增 GitHub 向 Gitee 自动镜像同步代码、Tag 与 Release 的 CI 流水线；新增英文版 `README_en.md`，完善双语 Release 说明模板与关联仓库链接。

## [1.2.0] - 2026-10-16

### ✨ Features & Improvements
- **内置 PDF 阅读器与全语言适配**：集成 PDF 阅读器，支持 `Cmd+S / Ctrl+S` 原地保存与明暗主题自适应，修复语言竞态并实现完整多语言实时重译；注册 `.txt` / `.text` / `.pdf` 全平台文件关联。
- **Git 与工具栏交互升级**：对齐 MarkNotePro 多模态能力基线；使用 GitHub 图标与“Git 管理 / 返回工作区”全语言提示，优化即时 Tooltip 与亮暗主题视觉；移除上栏多余 Tooltip。

### 🐛 Bug Fixes & Security
- **设置面板与安全加固**：修复设置面板异常；清洗 `BrowserLauncher.java` 子进程调用（PR #1 / CWE-78）；校准 16 位 KDBX 主密码建议与私有 Git 仓库安全规范。
