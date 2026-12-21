<p align="center"><img src="docs/assets/logo-small.png" alt="MarkTextPro" width="100" height="100"></p>

<h1 align="center">MarkTextPro</h1>

<div align="center">
  <strong>本地优先开放目录 Markdown 编辑器与工作台</strong><br>
  以 <strong>Markdown 编辑</strong> 为核心体验，直接面向代码仓库、真实磁盘目录树与工作区外任意独立文件开展编写与审阅，不强加笔记本层级束缚；同时以内置离线能力形式补充集成 Draw.io 架构图、MindMap 思维导图、PDF 批注、KDBX 加密密钥库与 2FA/SSH/SFTP（自动 2FA 验证与 ZMODEM 传输）、LAN Share / MarkShare 局域网互传、全局截屏贴图、剪贴板历史与 Git 同步。<br>
  <sub>支持 Linux、macOS、Windows（核心 Markdown 与离线工作台引擎 100% 本地可用）</sub>
</div>

<div align="center">
  <a href="README.md">English</a>
  <span> | </span>
  <strong>简体中文</strong>
</div>

<br>

<div align="center">
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-Non--Commercial%20%7C%20Commercial%20Auth-blue.svg" alt="LICENSE">
  </a>
  <a href="https://github.com/scott20201225/marktext-pro/releases">
    <img src="https://img.shields.io/github/downloads/scott20201225/marktext-pro/total.svg" alt="total download">
  </a>
  <a href="https://github.com/scott20201225/marktext-pro/releases/latest">
    <img src="https://img.shields.io/github/downloads/scott20201225/marktext-pro/latest/total.svg" alt="latest download">
  </a>
  <a href="https://gitee.com/cmflovekm/marktext-pro">
    <img src="https://img.shields.io/badge/Gitee-国内镜像仓库-red.svg?logo=gitee" alt="Gitee 镜像">
  </a>
</div>

<div align="center">
  <h4>
    <a href="#功能演示">功能演示</a>
    <span> · </span>
    <a href="#产品定位与双产品对比">产品对比</a>
    <span> · </span>
    <a href="#核心能力矩阵">核心能力</a>
    <span> · </span>
    <a href="#文件工作区与-git-联动">工作区与 Git</a>
    <span> · </span>
    <a href="#安全规范">安全规范</a>
    <span> · </span>
    <a href="#下载安装与源码构建">下载构建</a>
    <span> · </span>
    <a href="#开源协议与第三方声明">开源协议</a>
  </h4>
</div>

---

## 功能演示

以开放目录 Markdown 编辑为核心，一站式衔接补充工作台能力（Draw.io、MindMap 脑图、PDF 批注、KDBX/SSH、Git 版本同步、LAN/MarkShare 互传、截屏贴图与剪贴板历史）：

<p align="center">
  <img src="docs/assets/screenshots/feature-showcase.gif" alt="MarkTextPro 功能演示" width="100%">
</p>

## 产品定位与双产品对比

**MarkTextPro** 是一款**以 Markdown 为核心的本地优先开放目录编辑器与工作台**：不强加笔记本层级，左侧完整映射真实文件系统目录树并支持直开工作区外独立文件，非常适合代码仓库协作与文档编写；右侧同时提供多模态补充能力、KDBX/SSH 运维与 Git 联动。

原姊妹项目 **[MarkNotePro](https://github.com/scott20201225/marknote-pro)** 已于 **`v1.4.5` 封版归档**，后续所有维护与新功能迭代均统一合并至 **MarkTextPro**；原 MarkNotePro 用户无需格式转换，直接用 MarkTextPro 打开原有工作区目录即可无缝使用。对比如下：

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/product-compare-note.png" alt="MarkNotePro 结构化 Markdown 笔记视图" width="100%">
      <br>
      <sub><b>MarkNotePro</b>：聚焦分区层级管理 Markdown 笔记，过滤非笔记杂项</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/product-compare-text.png" alt="MarkTextPro 真实文件系统视图" width="100%">
      <br>
      <sub><b>MarkTextPro</b>：映射真实文件夹树，适合代码库与外部 Markdown 文档</sub>
    </td>
  </tr>
</table>

| 维度 | MarkTextPro（持续维护主力版） | [MarkNotePro](https://github.com/scott20201225/marknote-pro)（已于 v1.4.5 归档） |
| --- | --- | --- |
| **核心定位** | **开放目录 Markdown 编辑器与工作台**（真实目录与独立文件） | **Markdown 笔记与结构化知识工作台**（体系化知识沉淀） |
| **组织模型** | 开放文件系统真实目录树，支持直开工作区外独立 Markdown 与工作台文件 | 笔记工作区、分区组（支持子组）、分区与 Markdown 笔记（Tree / List 双视图） |
| **适用场景** | 代码仓库文档协作、项目 README 编写、自由目录与独立文件处理 | 个人长期 Markdown 知识库、体系化笔记、团队研发文档与资料归档 |
| **补充工作台** | 共享同一套离线扩展引擎（Draw.io、脑图、PDF、KDBX/2FA/SSH、Git 与局域网互传） | 同左 |
| **仓库与下载** | [GitHub Releases](https://github.com/scott20201225/marktext-pro/releases/latest) · [Gitee 镜像](https://gitee.com/cmflovekm/marktext-pro) | [v1.4.5 最终归档版](https://github.com/scott20201225/marknote-pro/releases/tag/v1.4.5) · [Gitee 归档](https://gitee.com/cmflovekm/marknote-pro) |

## 核心能力矩阵

### 1. 核心能力：Markdown 引擎（主体）

直接面向真实目录与外部路径读写开放 Markdown（`.md`）与补充格式文件，拒绝专有库与云端锁定：

- **Markdown（`.md`，核心能力）**：支持所见即所得与源码双模式、大纲导航、LaTeX 数学公式、Mermaid 流程图/图表、5 种 Callouts 警示块、快捷插入面板、任务批量编辑及增强表格（与 Excel 双向互操作）；本地图片自动归档至 `Attachments/` 相对路径，支持排版级 PDF / HTML 导出。

### 2. 补充离线文档与建模扩展（100% 离线内置）

直接集成在编辑器标签页中，无需切出 Markdown 工作流即可顺手处理配套工程图表与参考资料：

| 扩展模块 | 核心特性 | 导入导出与资源管理 |
| --- | --- | --- |
| **Draw.io 绘图** (`.drawio`) *（补充能力）* | 完整离线 diagrams.net 引擎：架构图、流程图、UML、ER 图、网络拓扑，多标签保活切换与自动保存 | 支持导出 `PNG`、`JPEG`、`SVG`、`PDF`、`HTML`、`XML` |
| **MindMap 脑图** (`.smm`) *（补充能力）* | 思维导图、逻辑图、目录/组织结构图、时间轴、鱼骨图 6 种结构；支持 LaTeX、贴纸、关联线、概要、外框与双向大纲 | 支持导入 `.xmind` / `.md` / `.smm` / `.json` / `.mind`；导出 `PNG`、`SVG`、`PDF`、`Markdown`、`JSON` 与打印 |
| **PDF 阅读批注** (`.pdf`) *（补充能力）* | 基于 Mozilla PDF.js：流式阅读、大纲缩略图、全文搜索、自适应缩放与明暗主题；高亮、下划线、手绘涂鸦、文字批注、图章与签名 | `Cmd+S / Ctrl+S` 原地静默覆盖保存，修改状态实时同步 |
| **纯文本轻量编辑** *（补充能力）* | 原生支持 `.txt`、`.json` 等常见纯文本与配置文件快速查看、轻量修改与保存 | 直接读写本地磁盘 |

### 3. 补充运维与安全能力：KDBX、2FA 与 SSH/SFTP

基于 [KDBXWeb](https://github.com/keeweb/kdbxweb) 构建本地 KeePass 兼容（`.kdbx`）凭据库与运维终端栈：

- **加密凭据管理**：独立主密码加密，支持分组、条目、自定义字段、标签筛选、附件预览、历史记录、回收站、主密码重置及受提取码保护的批量导入导出。
- **TOTP 2FA 动态口令**：实时环形倒计时，支持扫码、**粘贴剪贴板截图 (`Cmd+V / Ctrl+V`)** 与 `otpauth://` / Base32 URI 批量导入去重；与终端防重放打通。
- **SSH / 终端直连与传输**：**须先建立 `.kdbx` 密钥库并绑定条目凭据**，从条目一键打开独立终端发起 SSH/Telnet 连接（自动填充凭据与 **2FA 自动验证**），内置图形化 **SFTP 文件管理器** 与 **ZMODEM (`rz / sz`)** 传输。

### 4. 补充效率与共享套件

- **LAN Share 局域网网页共享**：一键发布目录或文档共享链接与二维码，支持密码验证、**「我的分享 / 他人分享」**双视图及重名冲突处理。
- **MarkShare 近场点对点快传**：同局域网自动发现设备，支持**拖拽至悬浮投放雷达**或右键加密直传（X25519 + AES-256-GCM + SAS 校验），可在 `MarkNotePro` 与 `MarkTextPro` 间跨应用互通。
- **多工作区切换与迁移**：支持工作区快速切换与分支变更时的自动合并提示/手动合并对比。
- **全局截屏、贴图与剪贴板历史**：快捷键全局截屏、桌面置顶贴图（Pin）及本地剪贴板历史检索。
- **多标签保活与外部直开**：工作区外任意 `.md` 与补充格式 `.drawio / .smm / .kdbx / .pdf / .txt / .json` 均可直接双击或拖入编辑。

## 文件工作区与 Git 联动

MarkTextPro 将 Git 工作流（基于 GitHub Desktop 核心理念）直接与真实文件目录树融合，支持仓库克隆、Diff 审阅、分支切换与推拉同步。

```mermaid
flowchart LR
  subgraph Workspace["真实文件工作区"]
    Root["根目录"] --> Folder["任意子文件夹"] --> Files[".md（核心）· .drawio / .smm / .pdf / .kdbx / 源码"]
    Root -. "自动隐藏工程目录" .-> Hidden[".git / .idea / .vscode / .vs / .claude / .codex / node_modules"]
  end

  Workspace <-->|"顶部视图切换"| Git["Git 工作区 (Diff / 分支 / 历史 / Push)"]
  Git -->|"切换仓库"| Confirm{"是否同步切换工作区？"}
  Confirm -->|"是"| Reload["安全切换并重载目录"]
  Confirm -->|"否"| GitOnly["仅切换 Git 仓库"]
  Root -->|"重命名根目录"| Sync["自动同步 Git 仓库路径"]
```

- **智能降噪与标签保护**：默认隐藏 `.git`、`node_modules`、IDE/Agent 配置目录等干扰项；执行剪切、粘贴、重命名或删除时，自动同步或关闭对应标签路径。

## 安全规范

1. **务必使用私有仓库（Private Repository）**：个人 Markdown 笔记、架构图与内部文档请勿托管于公开 Git 仓库。
2. **严禁推送 `.kdbx` 至公有仓库**：公开暴露密码库仍面临离线暴力爆破风险；公开项目请在 `.gitignore` 中排除 `*.kdbx`。
3. **使用 16 位高强度主密码**：建议设置满 16 位大小写字母与数字组合，避免弱口令或复用密码。

## 下载安装与源码构建

![platform](https://img.shields.io/static/v1.svg?label=Platform&message=Linux%20x64%20|%20macOS%20x64%2Farm64%20|%20Windows%20x64%2Farm64&style=for-the-badge)

- **GitHub Releases 官方下载**：[https://github.com/scott20201225/marktext-pro/releases/latest](https://github.com/scott20201225/marktext-pro/releases/latest)
- **Gitee 国内镜像**：[https://gitee.com/cmflovekm/marktext-pro](https://gitee.com/cmflovekm/marktext-pro)
- **安装包命名**：macOS `marktextpro-mac-(arm64|x64)-%version%.dmg` · Windows `marktextpro-win-(x64|arm64)-%version%-setup.exe` · Linux `deb / rpm / snap / tar.gz`

```bash
# 本地开发调试
pnpm install
pnpm --filter marktextpro dev

# 打包桌面客户端
pnpm --filter marktextpro build
```

## 开源协议与第三方声明

本项目采用 **[MarkTextPro 非商业使用与商业授权许可协议](LICENSE)**：

- **非商业使用免费**：个人学习、教育演示、学术研究及个人 Markdown 笔记/文档管理可免费下载使用。
- **商业使用须获授权**：未经著作权人（[ScottCheng](https://github.com/scott20201225)）事先书面授权，严禁将本项目（含源码、安装包、衍生版本或内置模块）用于销售、SaaS/商业产品集成、企业商用部署或去除版权标识后分发。

<details>
<summary>第三方开源与集成组件声明（7 项）</summary>

- **MarkText &amp; Muya**：MIT License (`Copyright (c) 2017-present Luo Ran &amp; MarkText Contributors`)
- **draw.io (diagrams.net)**：[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) (`Copyright (c) 2005-present JGraph Ltd`)
- **simple-mind-map**：[MIT License](https://github.com/wanglin2/mind-map/blob/main/LICENSE) (`Copyright (c) 2021-2023 The MindMap Team / wanglin2`)
- **KDBXWeb**：[MIT License](https://github.com/keeweb/kdbxweb/blob/master/LICENSE) (`Copyright (C) 2021-2025 Antelle`)
- **PDF.js**：[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) (`Copyright 2024 Mozilla Foundation`)
- **Tabby**：[MIT License](https://github.com/Eugeny/tabby/blob/master/LICENSE) (`Copyright (c) 2017-present Eugenia Kim (Eugeny)`)
- **GitHub Desktop**：MIT License (`Copyright (c) GitHub, Inc.`)

</details>
