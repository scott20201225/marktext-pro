<p align="center"><img src="docs/assets/logo-small.png" alt="MarkTextPro" width="100" height="100"></p>

<h1 align="center">MarkTextPro</h1>

<div align="center">
  <strong>Local-First Open-Filesystem Markdown Editor &amp; Workbench</strong><br>
  Built around <strong>Markdown editing</strong> over real disk folders, code repositories, and standalone external files without forcing notebook lock-in. Edit Markdown in clean WYSIWYG or Source mode—extended with built-in offline complementary tools including Draw.io diagrams, MindMaps, PDF annotation, an encrypted KDBX vault with TOTP 2FA &amp; vault-backed SSH/SFTP (auto-2FA &amp; ZMODEM), LAN Share / MarkShare local transfers, global screenshot pinning, clipboard history, and Git version sync.<br>
  <sub>Linux · macOS · Windows (Core Markdown &amp; offline workbench engines run 100% locally)</sub>
</div>

<div align="center">
  <strong>English</strong>
  <span> | </span>
  <a href="README-CN.md">简体中文</a>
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
    <img src="https://img.shields.io/badge/Gitee-Mirror%20Repo-red.svg?logo=gitee" alt="Gitee Mirror">
  </a>
</div>

<div align="center">
  <h4>
    <a href="#feature-showcase">Showcase</a>
    <span> · </span>
    <a href="#positioning--product-comparison">Comparison</a>
    <span> · </span>
    <a href="#core-capabilities">Capabilities</a>
    <span> · </span>
    <a href="#file-workspace--git-integration">Workspace &amp; Git</a>
    <span> · </span>
    <a href="#security-guidelines">Security</a>
    <span> · </span>
    <a href="#download--build">Download &amp; Build</a>
    <span> · </span>
    <a href="#license--third-party-notices">License</a>
  </h4>
</div>

---

## Feature Showcase

An overview centered on open-filesystem Markdown editing with built-in complementary workbench tools (Draw.io, MindMap, PDF annotation, KDBX/SSH, Git sync, LAN/MarkShare transfer, screenshot pinning &amp; clipboard history):

<p align="center">
  <img src="docs/assets/screenshots/feature-showcase.gif" alt="MarkTextPro Feature Showcase" width="100%">
</p>

## Positioning &amp; Product Comparison

**MarkTextPro** is a **local-first open-filesystem Markdown editor and workbench**: without imposing notebook hierarchies, the left sidebar maps real disk folder trees and opens standalone external files directly—ideal for repositories and project docs—while integrating complementary offline editors, KDBX/SSH tooling, LAN transfer, and Git synchronization.

Its former sibling **[MarkNotePro](https://github.com/scott20201225/marknote-pro)** concluded active development at **`v1.4.5` (Archived)** and has been consolidated into **MarkTextPro**. Existing MarkNotePro users can open their workspace folders directly in MarkTextPro with zero data conversion. Visual comparison of both workflows:

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/product-compare-note.png" alt="MarkNotePro Structured Markdown Notes View" width="100%">
      <br>
      <sub><b>MarkNotePro</b>: Structured Markdown note hierarchy, filtering out engineering clutter</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/product-compare-text.png" alt="MarkTextPro Authentic File System Markdown View" width="100%">
      <br>
      <sub><b>MarkTextPro</b>: Authentic disk folder trees for repos and standalone Markdown files</sub>
    </td>
  </tr>
</table>

| Dimension | MarkTextPro (Active · Unified Successor) | [MarkNotePro](https://github.com/scott20201225/marknote-pro) (Archived at v1.4.5) |
| --- | --- | --- |
| **Core Positioning** | **Open-Filesystem Markdown Editor &amp; Workbench** (folders &amp; repos) | **Markdown Note-Taking &amp; Knowledge Workbench** (structured PKM) |
| **Organization** | Real disk folder trees plus standalone external Markdown &amp; workbench files | Structured Workspace / Section Groups / Sections / Markdown Notes (Tree &amp; List views) |
| **Best For** | Code repositories, project READMEs, free folders &amp; ad-hoc Markdown editing | Long-term Markdown knowledge bases, structured study/tech notes &amp; organized vaults |
| **Complementary Workbench** | Shared offline engines (Draw.io, MindMap, PDF, KDBX/2FA/SSH, Git &amp; LAN transfer) | Same |
| **Links** | [GitHub Releases](https://github.com/scott20201225/marktext-pro/releases/latest) · [Gitee Mirror](https://gitee.com/cmflovekm/marktext-pro) | [Archived Final Release (v1.4.5)](https://github.com/scott20201225/marknote-pro/releases/tag/v1.4.5) · [Gitee Archive](https://gitee.com/cmflovekm/marknote-pro) |

## Core Capabilities

### 1. Primary Engine: Markdown Writing &amp; Editing

Read and write plain Markdown (`.md`) and complementary open formats directly inside real folders or external paths without proprietary lock-in:

- **Markdown (`.md`, Primary)**: Clean WYSIWYG &amp; Source editing modes, real-time outline, LaTeX math, Mermaid diagrams &amp; charts, 5 Callout styles, quick insert palette, bulk task editing, and an enhanced table toolkit (two-way Excel interop), with local images automatically stored in relative `Attachments/` folders and clean PDF/HTML export.

### 2. Complementary Offline Document Extensions

Built directly into the workbench tabs so you never need to leave your Markdown workspace for supporting technical artifacts:

| Extension | Key Features | Assets &amp; Import/Export |
| --- | --- | --- |
| **Draw.io** (`.drawio`) *(Complementary)* | Offline diagrams.net editor for architecture, flowcharts, UML, ER &amp; network topologies with multi-tab state &amp; auto-save | Export to `PNG`, `JPEG`, `SVG`, `PDF`, `HTML`, `XML` |
| **MindMap** (`.smm`) *(Complementary)* | 6 layouts (Mind Map, Logic, Organization, Catalog, Timeline, Fishbone); LaTeX, stickers, links, summaries, frames, synced outline &amp; shortcut panel | Import `.xmind` / `.md` / `.smm` / `.json` / `.mind`; export `PNG`, `SVG`, `PDF`, `Markdown`, `JSON` &amp; print |
| **PDF Reader &amp; Annotator** (`.pdf`) *(Complementary)* | Mozilla PDF.js engine: outline, thumbnails, full-text search, rotation &amp; adaptive dark/light themes; highlights, underline/strikethrough, freehand ink, text notes, stamps &amp; signatures | Silent in-place overwrite via `Cmd+S / Ctrl+S` with dirty-state sync |
| **Plain Text &amp; Config** *(Complementary)* | Fast viewing, lightweight editing &amp; in-place saving for `.txt`, `.json`, and common config files | Direct local disk read/write |

### 3. Complementary Security Workbench: KDBX, 2FA &amp; SSH/SFTP

Powered by [KDBXWeb](https://github.com/keeweb/kdbxweb) and an integrated terminal stack:

- **KDBX Credential Vault**: Master-password-protected `.kdbx` databases supporting groups, entries, custom fields, tags, attachments, revision history, recycle bin, password reset &amp; passcode-encrypted import/export.
- **TOTP 2FA Codes**: Live countdown timer supporting QR scanning, **clipboard screenshot pasting (`Cmd+V / Ctrl+V`)**, and batch `otpauth://` / Base32 URI import with deduplication &amp; anti-replay terminal integration.
- **SSH Direct Connect &amp; File Transfer**: **Requires an established `.kdbx` keystore**—sessions must be launched via stored entries, enabling **automated 2FA login**, a graphical **SFTP drawer**, and native **ZMODEM (`rz / sz`)** transfer.

### 4. Complementary Efficiency &amp; Sharing Suite

- **LAN Share Portal**: One-click LAN publishing with QR codes, passcode lock, **"My Shares / Shared With Me"** views, and conflict handling.
- **MarkShare P2P Direct Transfer**: Automatic LAN peer discovery with **drag-and-drop radar overlay** and encrypted device-to-device push (X25519 + AES-256-GCM + SAS verification), interoperable between `MarkNotePro` and `MarkTextPro`.
- **Multi-Workspace Switch &amp; Migration**: Switch workspaces smoothly with built-in **auto-merge prompts** and **manual conflict resolution**.
- **Screenshot, Screen Pinning &amp; Clipboard History**: Global hotkey capture, always-on-top screen pins, and searchable local clipboard history.
- **Standalone &amp; Multi-Tab Editing**: Open external `.md` and complementary `.drawio / .smm / .kdbx / .pdf / .txt / .json` files directly and keep multiple tabs alive across formats.

## File Workspace &amp; Git Integration

MarkTextPro pairs an integrated Git workspace (inspired by GitHub Desktop) directly with real directory trees for cloning, diff review, branching, commit history, and push/pull synchronization.

```mermaid
flowchart LR
  subgraph Workspace["Real File System Workspace"]
    Root["Workspace Root"] --> Folder["Any Subfolder"] --> Files[".md (Primary) · .drawio / .smm / .pdf / .kdbx / Code"]
    Root -. "Auto-Hidden" .-> Hidden[".git / .idea / .vscode / .vs / .claude / .codex / node_modules"]
  end

  Workspace <-->|"Mode Switch"| Git["Git View (Diff / Branches / History / Push)"]
  Git -->|"Select Repo"| Confirm{"Also switch file workspace?"}
  Confirm -->|"Yes"| Reload["Close tabs &amp; reload target"]
  Confirm -->|"No"| GitOnly["Switch Git repo only"]
  Root -->|"Rename Root"| Sync["Sync managed Git repo path"]
```

- **Noise Reduction &amp; Tab Sync**: Hides `.git`, `node_modules`, and IDE/agent config directories by default; cutting, pasting, renaming, or deleting files/folders safely updates or closes affected editor tabs.

## Security Guidelines

1. **Use Private Repositories**: Always host personal Markdown notes, architecture designs, and internal documents in **private** Git repositories.
2. **Never Push `.kdbx` to Public Repos**: Despite AES-256 / ChaCha20 encryption, exposing `.kdbx` publicly allows offline brute-force attempts. Exclude `*.kdbx` via `.gitignore` in open-source repos.
3. **Set a 16-Character Strong Master Password**: Use mixed-case letters and digits up to 16 characters and avoid weak or reused passwords.

## Download &amp; Build

![platform](https://img.shields.io/static/v1.svg?label=Platform&message=Linux%20x64%20|%20macOS%20x64%2Farm64%20|%20Windows%20x64%2Farm64&style=for-the-badge)

- **GitHub Releases**: [https://github.com/scott20201225/marktext-pro/releases/latest](https://github.com/scott20201225/marktext-pro/releases/latest)
- **Gitee Mirror**: [https://gitee.com/cmflovekm/marktext-pro](https://gitee.com/cmflovekm/marktext-pro)
- **Installers**: macOS `marktextpro-mac-(arm64|x64)-%version%.dmg` · Windows `marktextpro-win-(x64|arm64)-%version%-setup.exe` · Linux `deb / rpm / snap / tar.gz`

```bash
# Development
pnpm install
pnpm --filter marktextpro dev

# Production build
pnpm --filter marktextpro build
```

## License &amp; Third-Party Notices

Licensed under the **[MarkTextPro Non-Commercial Use and Commercial Authorization License](LICENSE)**:

- **Free for Non-Commercial Use**: Personal study, education, academic research, and personal Markdown note/document management.
- **Commercial Authorization Required**: Any commercial sale, SaaS bundling, enterprise commercial deployment, or redistribution without attribution requires prior written authorization from [ScottCheng](https://github.com/scott20201225).

<details>
<summary>Third-Party Open-Source Component Licenses (7 Components)</summary>

- **MarkText &amp; Muya**: MIT License (`Copyright (c) 2017-present Luo Ran &amp; MarkText Contributors`)
- **draw.io (diagrams.net)**: [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) (`Copyright (c) 2005-present JGraph Ltd`)
- **simple-mind-map**: [MIT License](https://github.com/wanglin2/mind-map/blob/main/LICENSE) (`Copyright (c) 2021-2023 The MindMap Team / wanglin2`)
- **KDBXWeb**: [MIT License](https://github.com/keeweb/kdbxweb/blob/master/LICENSE) (`Copyright (C) 2021-2025 Antelle`)
- **PDF.js**: [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) (`Copyright 2024 Mozilla Foundation`)
- **Tabby**: [MIT License](https://github.com/Eugeny/tabby/blob/master/LICENSE) (`Copyright (c) 2017-present Eugenia Kim (Eugeny)`)
- **GitHub Desktop**: MIT License (`Copyright (c) GitHub, Inc.`)

</details>
