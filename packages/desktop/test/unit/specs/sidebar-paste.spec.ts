import path from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { TreeNode } from '@/components/sideBar/types'

const {
  messageBoxMock,
  messageMock,
  ipcSendMock,
  emitMainIpc,
  clearIpcListeners,
  updatePathsAfterMoveMock,
  snapshotPathMoveStateMock
} = vi.hoisted(() => {
  const w = globalThis as unknown as {
      window?: {
        path?: {
          sep: string
          normalize: (p: string) => string
          basename: (p: string) => string
          dirname: (p: string) => string
          relative: (a: string, b: string) => string
          join: (...parts: string[]) => string
          isAbsolute: (p: string) => boolean
        }
        fileUtils?: {
          isSamePathSync: (a: string, b: string) => boolean
          isChildOfDirectory: (dir: string, child: string) => boolean
          hasMarkdownExtension: (n: string) => boolean
          pathExists: (p: string) => Promise<boolean>
          inspectPaste: (src: string, dest: string) => Promise<unknown>
          paste: (type: 'cut' | 'copy', src: string, dest: string, resolution?: string) => Promise<unknown>
          move: (src: string, dest: string) => Promise<void>
          copy: (src: string, dest: string) => Promise<void>
        }
        electron?: { ipcRenderer: { send: (...a: unknown[]) => void; on: (...a: unknown[]) => void } }
      }
    }

    const ipcSend = vi.fn()
    const ipcListeners = new Map<string, Array<(_e: unknown, payload: unknown) => void>>()
    w.window ??= {}
    w.window.path = {
      sep: '/',
      normalize: (p) => path.posix.normalize(p),
      basename: (p) => path.posix.basename(p),
      dirname: (p) => path.posix.dirname(p),
      relative: (a, b) => path.posix.relative(a, b),
      join: (...parts) => path.posix.join(...parts),
      isAbsolute: (p) => path.posix.isAbsolute(p)
    }
    w.window.fileUtils = {
      isSamePathSync: (a, b) => path.posix.normalize(a) === path.posix.normalize(b),
      isChildOfDirectory: (dir, child) => {
        const rel = path.posix.relative(dir, child)
        return Boolean(rel) && !rel.startsWith('..') && !path.posix.isAbsolute(rel)
      },
      hasMarkdownExtension: (n) => n.endsWith('.md'),
      pathExists: vi.fn(() => Promise.resolve(true)),
      inspectPaste: vi.fn(),
      paste: vi.fn(),
      move: vi.fn(() => Promise.resolve()),
      copy: vi.fn(() => Promise.resolve())
    }
    w.window.electron = {
      ipcRenderer: {
        send: ipcSend,
        on: vi.fn((...args: unknown[]) => {
          const [channel, handler] = args as [string, (_e: unknown, payload: unknown) => void]
          const list = ipcListeners.get(channel) ?? []
          list.push(handler)
          ipcListeners.set(channel, list)
        })
      }
    }

    return {
      messageBoxMock: Object.assign(vi.fn(), { close: vi.fn(), confirm: vi.fn() }),
      messageMock: Object.assign(vi.fn(), {
        success: vi.fn(),
        info: vi.fn(),
        warning: vi.fn(),
        error: vi.fn()
      }),
      ipcSendMock: ipcSend,
      emitMainIpc: (channel: string, payload: unknown) => {
        for (const handler of ipcListeners.get(channel) ?? []) {
          handler(null, payload)
        }
      },
      clearIpcListeners: () => ipcListeners.clear(),
      updatePathsAfterMoveMock: vi.fn(),
      snapshotPathMoveStateMock: vi.fn(() => [])
    }
  })

const { popupContextMenuMock } = vi.hoisted(() => ({
  popupContextMenuMock: vi.fn()
}))

vi.mock('@/contextMenu/popupMenu', () => ({
  popupContextMenu: popupContextMenuMock
}))

vi.mock('@element-plus/icons-vue', () => ({
  Check: { name: 'Check' },
  Close: { name: 'Close' },
  Document: { name: 'Document' },
  Folder: { name: 'Folder' },
  Search: { name: 'Search' }
}))

vi.mock('element-plus', () => ({
  ElButton: { name: 'ElButton' },
  ElIcon: { name: 'ElIcon' },
  ElMessage: messageMock,
  ElMessageBox: messageBoxMock
}))

vi.mock('@/services/notification', () => ({
  default: { notify: vi.fn(), name: 'notify' }
}))

vi.mock('@/store/editor', () => ({
  useEditorStore: () => ({
    SNAPSHOT_PATH_MOVE_STATE: snapshotPathMoveStateMock,
    UPDATE_PATHS_AFTER_MOVE: updatePathsAfterMoveMock,
    RENAME_IF_NEEDED: ({ src, dest }: { src: string; dest: string }) =>
      updatePathsAfterMoveMock({ src, dest })
  })
}))

vi.mock('@/store/preferences', () => ({
  usePreferencesStore: () => ({
    fileSortBy: 'title',
    fileSortOrder: 'asc'
  })
}))

vi.mock('@/store/layout', () => ({
  useLayoutStore: () => ({
    SET_LAYOUT: vi.fn(),
    DISPATCH_LAYOUT_MENU_ITEMS: vi.fn()
  })
}))

import { collectMovableTargetDirectories, useProjectStore } from '@/store/project'
import { showContextMenu } from '@/contextMenu/sideBar'
import bus from '@/bus'

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0))

const makeFolder = (pathname: string, folders: TreeNode[] = [], files: TreeNode['files'] = []): TreeNode => ({
  id: `id-${pathname}`,
  pathname,
  name: path.posix.basename(pathname) || pathname,
  isCollapsed: true,
  isDirectory: true,
  isFile: false,
  isMarkdown: false,
  folders,
  files
})

const makeFile = (pathname: string): TreeNode['files'][number] => ({
  id: `id-${pathname}`,
  pathname,
  name: path.posix.basename(pathname),
  isDirectory: false,
  isFile: true,
  isMarkdown: true
})

const extractDialogButtons = (vnode: unknown): Array<{ label: string; onClick: () => void }> => {
  const buttons: Array<{ label: string; onClick: () => void }> = []
  const readChildrenText = (children: unknown): string => {
    if (typeof children === 'function') {
      return String((children as () => unknown)())
    }
    if (children && typeof children === 'object' && 'default' in children) {
      const slot = (children as { default?: () => unknown }).default
      if (typeof slot === 'function') return String(slot())
    }
    return String(children ?? '')
  }
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    const v = node as {
      type?: { name?: string }
      props?: { onClick?: () => void }
      children?: unknown
    }
    if (v.type?.name === 'ElButton' && typeof v.props?.onClick === 'function') {
      buttons.push({ label: readChildrenText(v.children), onClick: v.props.onClick })
    }
    if (Array.isArray(v.children)) {
      v.children.forEach(visit)
    }
  }
  visit(vnode)
  return buttons
}

const renderAndResolveConflictDialog = (
  message: unknown,
  options: {
    selectStrategy?: 'rename' | 'skip' | 'overwrite'
    confirmAction?: 'ok' | 'cancel'
  }
): { strategyLabels: string[]; footerLabels: string[]; tipClass: string } => {
  const msg = message as { type?: { name?: string; setup?: () => () => unknown } }
  const render = msg.type!.setup!()
  let tree = render()

  const collectStrategies = (node: unknown): Array<{ label: string; value: string; onClick: () => void }> => {
    const out: Array<{ label: string; value: string; onClick: () => void }> = []
    const walk = (n: unknown) => {
      if (!n || typeof n !== 'object') return
      const v = n as { props?: { 'data-strategy'?: string; onClick?: () => void }; children?: unknown }
      if (v.props?.['data-strategy'] && typeof v.props.onClick === 'function') {
        out.push({
          value: v.props['data-strategy'],
          label: String(v.children ?? ''),
          onClick: v.props.onClick
        })
      }
      if (Array.isArray(v.children)) v.children.forEach(walk)
    }
    walk(node)
    return out
  }

  const findTipClass = (node: unknown): string => {
    if (!node || typeof node !== 'object') return ''
    const v = node as { props?: { class?: string }; children?: unknown }
    if (typeof v.props?.class === 'string' && v.props.class.includes('mt-conflict-tip')) {
      return v.props.class
    }
    if (Array.isArray(v.children)) {
      for (const child of v.children) {
        const found = findTipClass(child)
        if (found) return found
      }
    }
    return ''
  }

  const strategies = collectStrategies(tree)
  if (options.selectStrategy) {
    strategies.find((s) => s.value === options.selectStrategy)?.onClick()
    tree = render()
  }

  const tipClass = findTipClass(tree)
  const footerButtons = extractDialogButtons(tree)
  const actionLabel = options.confirmAction === 'cancel' ? '取消' : '确定'
  footerButtons.find((b) => b.label === actionLabel)?.onClick()

  return {
    strategyLabels: strategies.map((s) => s.label),
    footerLabels: footerButtons.map((b) => b.label),
    tipClass
  }
}

describe('sidebar paste & rename tree/conflict behavior', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    clearIpcListeners()
    bus.all.clear()
  })

  it('refreshes projectTree immediately on cut+paste of a folder and notifies success', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const folderToMove = makeFolder('/ws/A/MarkSlf', [], [makeFile('/ws/A/MarkSlf/note.md')])
    const folderA = makeFolder('/ws/A', [folderToMove])
    const folderB = makeFolder('/ws/B')
    store.projectTree = makeFolder('/ws', [folderA, folderB])

    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: false,
      srcIsDirectory: true,
      destIsDirectory: false,
      samePath: false,
      conflicts: []
    }))
    window.fileUtils.paste = vi.fn(async () => ({
      merged: false,
      removedSrc: true,
      movedItems: [{ src: '/ws/A/MarkSlf', dest: '/ws/B/MarkSlf', isDirectory: true }],
      copiedItems: [],
      skippedCount: 0,
      conflictCount: 0
    }))

    store.activeItem = folderToMove
    bus.emit('SIDEBAR::copy-cut', 'cut')

    store.activeItem = folderB
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(folderA.folders).toHaveLength(0)
    expect(folderB.folders).toHaveLength(1)
    expect(folderB.folders[0].pathname).toBe('/ws/B/MarkSlf')
    expect(folderB.folders[0].files[0].pathname).toBe('/ws/B/MarkSlf/note.md')
    expect(folderB.isCollapsed).toBe(false)
    expect(store.clipboard).toBeNull()
    expect(updatePathsAfterMoveMock).toHaveBeenCalledWith({
      src: '/ws/A/MarkSlf',
      dest: '/ws/B/MarkSlf',
      snapshot: []
    })
    expect(ipcSendMock).toHaveBeenCalledWith('mt::sidebar-path-renamed', {
      src: '/ws/A/MarkSlf',
      dest: '/ws/B/MarkSlf'
    })
    expect(messageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        message: '已移动“MarkSlf”到目标目录。',
        offset: 5,
        customClass: 'mt-transfer-toast'
      })
    )

    // Subsequent cut from the refreshed location uses the new pathname, never the old stale path.
    store.activeItem = folderB.folders[0]
    bus.emit('SIDEBAR::copy-cut', 'cut')
    expect(store.clipboard?.src).toBe('/ws/B/MarkSlf')
  })

  it('clones copied folder subtree with fresh ids immediately into projectTree', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const srcFolder = makeFolder('/ws/A/Docs', [], [makeFile('/ws/A/Docs/readme.md')])
    const folderA = makeFolder('/ws/A', [srcFolder])
    const folderB = makeFolder('/ws/B')
    store.projectTree = makeFolder('/ws', [folderA, folderB])

    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: false,
      srcIsDirectory: true,
      destIsDirectory: false,
      samePath: false,
      conflicts: []
    }))
    window.fileUtils.paste = vi.fn(async () => ({
      merged: false,
      removedSrc: false,
      movedItems: [],
      copiedItems: [{ src: '/ws/A/Docs', dest: '/ws/B/Docs', isDirectory: true }],
      skippedCount: 0,
      conflictCount: 0
    }))

    store.activeItem = srcFolder
    bus.emit('SIDEBAR::copy-cut', 'copy')
    store.activeItem = folderB
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(folderA.folders).toHaveLength(1)
    expect(folderB.folders).toHaveLength(1)
    expect(folderB.folders[0].pathname).toBe('/ws/B/Docs')
    expect(folderB.folders[0].id).not.toBe(srcFolder.id)
    expect(folderB.folders[0].files[0].pathname).toBe('/ws/B/Docs/readme.md')
    expect(folderB.folders[0].files[0].id).not.toBe(srcFolder.files[0].id)
    expect(messageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        message: '已复制并粘贴“Docs”。'
      })
    )
  })

  it('supports rename and overwrite resolutions on conflict and omits overwrite when copying into same parent', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const fileA = makeFile('/ws/A/note.md')
    const folderA = makeFolder('/ws/A', [], [fileA])
    const folderB = makeFolder('/ws/B', [], [makeFile('/ws/B/note.md')])
    store.projectTree = makeFolder('/ws', [folderA, folderB])

    // 1. Copy into folder B and choose Rename -> note (1).md appears immediately
    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: true,
      srcIsDirectory: false,
      destIsDirectory: false,
      samePath: false,
      conflicts: [
        {
          relativePath: 'note.md',
          srcPath: '/ws/A/note.md',
          destPath: '/ws/B/note.md',
          srcType: 'file' as const,
          destType: 'file' as const
        }
      ]
    }))
    messageBoxMock.mockImplementation((opts: { message: unknown }) => {
      const { strategyLabels, footerLabels, tipClass } = renderAndResolveConflictDialog(opts.message, {
        selectStrategy: 'rename',
        confirmAction: 'ok'
      })
      expect(strategyLabels).toEqual(['重命名', '跳过', '覆盖'])
      expect(footerLabels).toEqual(['取消', '确定'])
      expect(tipClass).toContain('strategy-rename')
      return Promise.resolve()
    })
    window.fileUtils.paste = vi.fn(async () => ({
      merged: false,
      removedSrc: false,
      movedItems: [],
      copiedItems: [{ src: '/ws/A/note.md', dest: '/ws/B/note (1).md', isDirectory: false }],
      skippedCount: 0,
      conflictCount: 1
    }))

    store.activeItem = fileA
    bus.emit('SIDEBAR::copy-cut', 'copy')
    store.activeItem = folderB
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(window.fileUtils.paste).toHaveBeenCalledWith('copy', '/ws/A/note.md', '/ws/B/note.md', 'rename')
    expect(folderB.files.map((f) => f.pathname)).toEqual(['/ws/B/note (1).md', '/ws/B/note.md'])

    // 2. Copy single file into the same parent directory (samePath = true) ->
    // auto-renames directly without showing a conflict dialog or error.
    vi.clearAllMocks()
    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: true,
      srcIsDirectory: false,
      destIsDirectory: false,
      samePath: true,
      conflicts: [
        {
          relativePath: 'note.md',
          srcPath: '/ws/A/note.md',
          destPath: '/ws/A/note.md',
          srcType: 'file' as const,
          destType: 'file' as const
        }
      ]
    }))
    window.fileUtils.paste = vi.fn(async () => ({
      merged: false,
      removedSrc: false,
      movedItems: [],
      copiedItems: [{ src: '/ws/A/note.md', dest: '/ws/A/note (1).md', isDirectory: false }],
      skippedCount: 0,
      conflictCount: 1
    }))

    store.activeItem = fileA
    bus.emit('SIDEBAR::copy-cut', 'copy')
    store.activeItem = folderA
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(messageBoxMock).not.toHaveBeenCalled()
    expect(window.fileUtils.paste).toHaveBeenCalledWith('copy', '/ws/A/note.md', '/ws/A/note.md', 'rename')
    expect(folderA.files.map((f) => f.pathname)).toEqual(['/ws/A/note (1).md', '/ws/A/note.md'])
    expect(messageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        message: '已复制并粘贴“note.md”。'
      })
    )
  })

  it('prompts conflict dialog (Rename / Overwrite / Skip) on same-dir file collision and applies chosen resolution', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const srcFile = makeFile('/ws/A/Docs/dup.md')
    const freshFile = makeFile('/ws/A/Docs/fresh.md')
    const srcFolder = makeFolder('/ws/A/Docs', [], [srcFile, freshFile])
    const folderA = makeFolder('/ws/A', [srcFolder])
    const existingDestDocs = makeFolder('/ws/B/Docs', [], [makeFile('/ws/B/Docs/dup.md')])
    const folderB = makeFolder('/ws/B', [existingDestDocs])
    store.projectTree = makeFolder('/ws', [folderA, folderB])

    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: true,
      srcIsDirectory: true,
      destIsDirectory: true,
      samePath: false,
      conflicts: [
        {
          relativePath: 'dup.md',
          srcPath: '/ws/A/Docs/dup.md',
          destPath: '/ws/B/Docs/dup.md',
          srcType: 'file' as const,
          destType: 'file' as const
        }
      ]
    }))

    let observedStrategyLabels: string[] = []
    let observedFooterLabels: string[] = []
    let observedTipClass = ''
    messageBoxMock.mockImplementation((opts: { message: unknown }) => {
      const res = renderAndResolveConflictDialog(opts.message, {
        selectStrategy: 'skip',
        confirmAction: 'ok'
      })
      observedStrategyLabels = res.strategyLabels
      observedFooterLabels = res.footerLabels
      observedTipClass = res.tipClass
      return Promise.resolve()
    })

    window.fileUtils.paste = vi.fn(async () => ({
      merged: true,
      removedSrc: false,
      movedItems: [{ src: '/ws/A/Docs/fresh.md', dest: '/ws/B/Docs/fresh.md', isDirectory: false }],
      copiedItems: [],
      skippedCount: 1,
      conflictCount: 1
    }))

    store.activeItem = srcFolder
    bus.emit('SIDEBAR::copy-cut', 'cut')
    store.activeItem = folderB
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(observedStrategyLabels).toEqual(['重命名', '跳过', '覆盖'])
    expect(observedFooterLabels).toEqual(['取消', '确定'])
    expect(observedTipClass).toContain('strategy-skip')
    expect(window.fileUtils.paste).toHaveBeenCalledWith('cut', '/ws/A/Docs', '/ws/B/Docs', 'skip')
    expect(srcFolder.files.map((f) => f.pathname)).toEqual(['/ws/A/Docs/dup.md'])
    expect(existingDestDocs.files.map((f) => f.pathname)).toEqual([
      '/ws/B/Docs/dup.md',
      '/ws/B/Docs/fresh.md'
    ])
  })

  it('merges disjoint folders cleanly without showing conflict dialog', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const freshFile = makeFile('/ws/A/Docs/fresh.md')
    const srcFolder = makeFolder('/ws/A/Docs', [], [freshFile])
    const folderA = makeFolder('/ws/A', [srcFolder])
    const existingDestDocs = makeFolder('/ws/B/Docs', [], [makeFile('/ws/B/Docs/old.md')])
    const folderB = makeFolder('/ws/B', [existingDestDocs])
    store.projectTree = makeFolder('/ws', [folderA, folderB])

    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: true,
      srcIsDirectory: true,
      destIsDirectory: true,
      samePath: false,
      conflicts: []
    }))
    window.fileUtils.paste = vi.fn(async () => ({
      merged: true,
      removedSrc: true,
      movedItems: [{ src: '/ws/A/Docs/fresh.md', dest: '/ws/B/Docs/fresh.md', isDirectory: false }],
      copiedItems: [],
      skippedCount: 0,
      conflictCount: 0
    }))

    store.activeItem = srcFolder
    bus.emit('SIDEBAR::copy-cut', 'cut')
    store.activeItem = folderB
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(messageBoxMock).not.toHaveBeenCalled()
    expect(window.fileUtils.paste).toHaveBeenCalledWith('cut', '/ws/A/Docs', '/ws/B/Docs', undefined)
    expect(folderA.folders).toHaveLength(0)
    expect(existingDestDocs.files.map((f) => f.pathname)).toEqual([
      '/ws/B/Docs/fresh.md',
      '/ws/B/Docs/old.md'
    ])
    expect(messageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        message: '已合并“Docs”到目标文件夹。'
      })
    )
  })

  it('supports rename and overwrite resolutions on conflict', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const fileA = makeFile('/ws/A/note.md')
    const folderA = makeFolder('/ws/A', [], [fileA])
    const folderB = makeFolder('/ws/B', [], [makeFile('/ws/B/note.md')])
    store.projectTree = makeFolder('/ws', [folderA, folderB])

    // 1. Copy into folder B and choose Rename -> note (1).md appears immediately
    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: true,
      srcIsDirectory: false,
      destIsDirectory: false,
      samePath: false,
      conflicts: [
        {
          relativePath: 'note.md',
          srcPath: '/ws/A/note.md',
          destPath: '/ws/B/note.md',
          srcType: 'file' as const,
          destType: 'file' as const
        }
      ]
    }))
    messageBoxMock.mockImplementation((opts: { message: unknown }) => {
      const { strategyLabels, footerLabels, tipClass } = renderAndResolveConflictDialog(opts.message, {
        selectStrategy: 'rename',
        confirmAction: 'ok'
      })
      expect(strategyLabels).toEqual(['重命名', '跳过', '覆盖'])
      expect(footerLabels).toEqual(['取消', '确定'])
      expect(tipClass).toContain('strategy-rename')
      return Promise.resolve()
    })
    window.fileUtils.paste = vi.fn(async () => ({
      merged: false,
      removedSrc: false,
      movedItems: [],
      copiedItems: [{ src: '/ws/A/note.md', dest: '/ws/B/note (1).md', isDirectory: false }],
      skippedCount: 0,
      conflictCount: 1
    }))

    store.activeItem = fileA
    bus.emit('SIDEBAR::copy-cut', 'copy')
    store.activeItem = folderB
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(window.fileUtils.paste).toHaveBeenCalledWith('copy', '/ws/A/note.md', '/ws/B/note.md', 'rename')
    expect(folderB.files.map((f) => f.pathname)).toEqual(['/ws/B/note (1).md', '/ws/B/note.md'])

    // 2. Copy single file into the same parent directory (samePath = true) ->
    // auto-renames directly without showing a conflict dialog or error.
    vi.clearAllMocks()
    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: true,
      srcIsDirectory: false,
      destIsDirectory: false,
      samePath: true,
      conflicts: [
        {
          relativePath: 'note.md',
          srcPath: '/ws/A/note.md',
          destPath: '/ws/A/note.md',
          srcType: 'file' as const,
          destType: 'file' as const
        }
      ]
    }))
    window.fileUtils.paste = vi.fn(async () => ({
      merged: false,
      removedSrc: false,
      movedItems: [],
      copiedItems: [{ src: '/ws/A/note.md', dest: '/ws/A/note (1).md', isDirectory: false }],
      skippedCount: 0,
      conflictCount: 1
    }))

    store.activeItem = fileA
    bus.emit('SIDEBAR::copy-cut', 'copy')
    store.activeItem = folderA
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(messageBoxMock).not.toHaveBeenCalled()
    expect(window.fileUtils.paste).toHaveBeenCalledWith('copy', '/ws/A/note.md', '/ws/A/note.md', 'rename')
    expect(folderA.files.map((f) => f.pathname)).toEqual(['/ws/A/note (1).md', '/ws/A/note.md'])
    expect(messageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        message: '已复制并粘贴“note.md”。'
      })
    )
  })

  it('aborts cleanly without calling paste or clearing clipboard when conflict dialog is cancelled', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const fileA = makeFile('/ws/A/readme.md')
    const folderA = makeFolder('/ws/A', [], [fileA])
    const folderB = makeFolder('/ws/B', [], [makeFile('/ws/B/readme.md')])
    store.projectTree = makeFolder('/ws', [folderA, folderB])

    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: true,
      srcIsDirectory: false,
      destIsDirectory: false,
      samePath: false,
      conflicts: [
        {
          relativePath: 'readme.md',
          srcPath: '/ws/A/readme.md',
          destPath: '/ws/B/readme.md',
          srcType: 'file' as const,
          destType: 'file' as const
        }
      ]
    }))
    messageBoxMock.mockImplementation((opts: { message: unknown }) => {
      // Selecting overwrite alone must NOT execute until the user explicitly clicks 确定; clicking 取消 aborts safely.
      const res = renderAndResolveConflictDialog(opts.message, {
        selectStrategy: 'overwrite',
        confirmAction: 'cancel'
      })
      expect(res.tipClass).toContain('strategy-overwrite')
      return Promise.resolve()
    })

    store.activeItem = fileA
    bus.emit('SIDEBAR::copy-cut', 'cut')
    store.activeItem = folderB
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(window.fileUtils.paste).not.toHaveBeenCalled()
    expect(store.clipboard?.src).toBe('/ws/A/readme.md')
  })

  it('blocks pasting a folder into itself or a subfolder with a normal warning', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const child = makeFolder('/ws/A/Sub')
    const folderA = makeFolder('/ws/A', [child])
    store.projectTree = makeFolder('/ws', [folderA])

    store.activeItem = folderA
    bus.emit('SIDEBAR::copy-cut', 'copy')
    store.activeItem = child
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(window.fileUtils.inspectPaste).not.toHaveBeenCalled()
    expect(window.fileUtils.paste).not.toHaveBeenCalled()
    expect(messageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'warning',
        message: '不能将文件夹粘贴到自身或其子文件夹中。'
      })
    )
  })

  it('shows a clean human-readable error when source path no longer exists', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const folderB = makeFolder('/ws/B')
    store.projectTree = makeFolder('/ws', [folderB])

    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: false,
      destExists: false,
      srcIsDirectory: false,
      destIsDirectory: false,
      samePath: false,
      conflicts: []
    }))

    store.clipboard = { type: 'cut', src: '/ws/MissingFolder', isDirectory: true }
    store.activeItem = folderB
    bus.emit('SIDEBAR::paste')
    await flushPromises()

    expect(window.fileUtils.paste).not.toHaveBeenCalled()
    expect(messageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'error',
        message: '源文件或文件夹“MissingFolder”已不存在，请刷新目录后重试。'
      })
    )
  })

  it('renames folder in projectTree accurately even when activeItem switched to a file on blur', async () => {
    const store = useProjectStore()
    const folderA = makeFolder('/ws/FolderA', [], [makeFile('/ws/FolderA/note.md')])
    const otherFile = makeFile('/ws/other.md')
    store.projectTree = makeFolder('/ws', [folderA], [otherFile])

    store.renameCache = '/ws/FolderA'
    store.activeItem = otherFile // simulates blur onto another file before rename commits
    store.RENAME_IN_SIDEBAR('FolderB')
    await flushPromises()

    expect(store.projectTree.folders[0].pathname).toBe('/ws/FolderB')
    expect(store.projectTree.folders[0].files[0].pathname).toBe('/ws/FolderB/note.md')
    expect(updatePathsAfterMoveMock).toHaveBeenCalledWith({
      src: '/ws/FolderA',
      dest: '/ws/FolderB',
      snapshot: undefined
    })
  })

  it('removes Cut and replaces it with Move To while keeping Copy and Paste in sidebar context menu', () => {
    showContextMenu({ clientX: 10, clientY: 20 }, true, true)
    const items = popupContextMenuMock.mock.calls[0][0] as Array<{ id?: string; enabled?: boolean }>
    const ids = items.map((item) => item?.id).filter(Boolean)

    expect(ids).not.toContain('cutMenuItem')
    expect(ids).toContain('copyMenuItem')
    expect(ids).toContain('pasteMenuItem')
    expect(ids).toContain('moveToMenuItem')
    expect(items.find((item) => item?.id === 'moveToMenuItem')?.enabled).toBe(true)

    popupContextMenuMock.mockClear()
    showContextMenu({ clientX: 10, clientY: 20 }, false, false)
    const rootItems = popupContextMenuMock.mock.calls[0][0] as Array<{ id?: string; enabled?: boolean }>
    expect(rootItems.find((item) => item?.id === 'pasteMenuItem')?.enabled).toBe(false)
    expect(rootItems.find((item) => item?.id === 'moveToMenuItem')?.enabled).toBe(false)
  })

  it('collects workspace root and recursive subdirs for Move To, excluding src and its descendants', () => {
    const nestedChild = makeFolder('/ws/A/Target/Nested')
    const targetFolder = makeFolder('/ws/A/Target', [nestedChild])
    const siblingInA = makeFolder('/ws/A/Sibling')
    const folderA = makeFolder('/ws/A', [targetFolder, siblingInA], [makeFile('/ws/A/doc.md')])
    const folderB = makeFolder('/ws/B', [makeFolder('/ws/B/Deep')])
    const root = makeFolder('/ws', [folderA, folderB])

    const options = collectMovableTargetDirectories(root, '/ws/A/Target')
    expect(options.map((o) => ({ pathname: o.pathname, disabled: o.disabled, depth: o.depth }))).toEqual([
      { pathname: '/ws', disabled: false, depth: 0 },
      { pathname: '/ws/A', disabled: true, depth: 1 },
      { pathname: '/ws/A/Sibling', disabled: false, depth: 2 },
      { pathname: '/ws/B', disabled: false, depth: 1 },
      { pathname: '/ws/B/Deep', disabled: false, depth: 2 }
    ])
  })

  it('moves folder to picked workspace directory via SIDEBAR::move-to with merge and conflict handling', async () => {
    const store = useProjectStore()
    store.LISTEN_FOR_SIDEBAR_CONTEXT_MENU()

    const dupFile = makeFile('/ws/A/Docs/dup.md')
    const docsFolder = makeFolder('/ws/A/Docs', [makeFolder('/ws/A/Docs/Sub')], [dupFile])
    const folderA = makeFolder('/ws/A', [docsFolder])
    const destDocs = makeFolder('/ws/B/Docs', [], [makeFile('/ws/B/Docs/dup.md')])
    const folderB = makeFolder('/ws/B', [destDocs])
    store.projectTree = makeFolder('/ws', [folderA, folderB])

    window.fileUtils.inspectPaste = vi.fn(async () => ({
      srcExists: true,
      destExists: true,
      srcIsDirectory: true,
      destIsDirectory: true,
      samePath: false,
      conflicts: [
        {
          relativePath: 'dup.md',
          srcPath: '/ws/A/Docs/dup.md',
          destPath: '/ws/B/Docs/dup.md',
          srcType: 'file' as const,
          destType: 'file' as const
        }
      ]
    }))
    window.fileUtils.paste = vi.fn(async () => ({
      merged: true,
      removedSrc: true,
      movedItems: [
        { src: '/ws/A/Docs/Sub', dest: '/ws/B/Docs/Sub', isDirectory: true },
        { src: '/ws/A/Docs/dup.md', dest: '/ws/B/Docs/dup (1).md', isDirectory: false }
      ],
      copiedItems: [],
      skippedCount: 0,
      conflictCount: 1
    }))

    messageBoxMock.mockImplementation((opts: { message: unknown }) => {
      const msg = opts.message as { type?: { name?: string; setup?: () => () => unknown } }
      if (msg.type?.name === 'SidebarMoveTargetDialog' && typeof msg.type.setup === 'function') {
        const render = msg.type.setup()
        const treeVNode = render()
        const findOptionByPath = (node: unknown, targetPath: string): { props?: { onClick?: () => void } } | null => {
          if (!node || typeof node !== 'object') return null
          const v = node as { props?: { 'data-pathname'?: string; onClick?: () => void }; children?: unknown }
          if (v.props?.['data-pathname'] === targetPath) return v
          if (Array.isArray(v.children)) {
            for (const child of v.children) {
              const found = findOptionByPath(child, targetPath)
              if (found) return found
            }
          }
          return null
        }
        const targetOption = findOptionByPath(treeVNode, '/ws/B')
        targetOption?.props?.onClick?.()
        const updatedTree = render()
        const confirmBtn = extractDialogButtons(updatedTree).find((b) => b.label === '移动到此处')
        confirmBtn?.onClick()
        return Promise.resolve()
      }

      renderAndResolveConflictDialog(opts.message, {
        selectStrategy: 'rename',
        confirmAction: 'ok'
      })
      return Promise.resolve()
    })

    store.activeItem = docsFolder
    bus.emit('SIDEBAR::move-to')
    await flushPromises()

    expect(window.fileUtils.inspectPaste).toHaveBeenCalledWith('/ws/A/Docs', '/ws/B/Docs')
    expect(window.fileUtils.paste).toHaveBeenCalledWith('cut', '/ws/A/Docs', '/ws/B/Docs', 'rename')
    expect(folderA.folders).toHaveLength(0)
    expect(destDocs.folders.map((f) => f.pathname)).toEqual(['/ws/B/Docs/Sub'])
    expect(destDocs.files.map((f) => f.pathname)).toEqual(['/ws/B/Docs/dup (1).md', '/ws/B/Docs/dup.md'])
    expect(messageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        message: '已合并“Docs”到目标文件夹。'
      })
    )
  })

  it('preserves expanded folder state across workspace reload unless the folder was deleted', async () => {
    vi.useFakeTimers()
    try {
      const store = useProjectStore()
      store.LISTEN_FOR_LOAD_PROJECT()
      store.LISTEN_FOR_UPDATE_PROJECT()

      const expandedSub = makeFolder('/ws/A/Sub')
      expandedSub.isCollapsed = false
      const expandedA = makeFolder('/ws/A', [expandedSub])
      expandedA.isCollapsed = false
      const expandedLate = makeFolder('/ws/Late')
      expandedLate.isCollapsed = false
      const deletedExpanded = makeFolder('/ws/Deleted')
      deletedExpanded.isCollapsed = false
      const collapsedB = makeFolder('/ws/B')
      collapsedB.isCollapsed = true
      store.projectTree = makeFolder('/ws', [expandedA, expandedLate, deletedExpanded, collapsedB])

      // Simulate mt::reload-workspace flow: scan starts -> open-directory reloads tree
      emitMainIpc('mt::workspace-scan-state', { rootPath: '/ws', scanning: true })
      emitMainIpc('mt::open-directory', '/ws')

      // File event inside /ws/A/Sub arrives BEFORE addDir events
      emitMainIpc('mt::update-object-tree', {
        type: 'add',
        change: { pathname: '/ws/A/Sub/note.md', name: 'note.md', isFile: true, isMarkdown: true }
      })
      emitMainIpc('mt::update-object-tree', {
        type: 'addDir',
        change: { pathname: '/ws/B', name: 'B', isDirectory: true }
      })

      // Even if chokidar ready (scanning: false) fires before trailing async stat() addDir finishes,
      // /ws/Late arriving shortly afterwards still stays expanded.
      emitMainIpc('mt::workspace-scan-state', { rootPath: '/ws', scanning: false })
      vi.advanceTimersByTime(50)
      emitMainIpc('mt::update-object-tree', {
        type: 'addDir',
        change: { pathname: '/ws/Late', name: 'Late', isDirectory: true }
      })

      const nextA = store.projectTree?.folders.find((f) => f.pathname === '/ws/A')
      const nextSub = nextA?.folders.find((f) => f.pathname === '/ws/A/Sub')
      const nextLate = store.projectTree?.folders.find((f) => f.pathname === '/ws/Late')
      const nextB = store.projectTree?.folders.find((f) => f.pathname === '/ws/B')
      const nextDeleted = store.projectTree?.folders.find((f) => f.pathname === '/ws/Deleted')

      expect(nextA?.isCollapsed).toBe(false)
      expect(nextSub?.isCollapsed).toBe(false)
      expect(nextLate?.isCollapsed).toBe(false)
      expect(nextB?.isCollapsed).toBe(true)
      expect(nextDeleted).toBeUndefined()

      // After quiet settle period, deleted folder path is purged so creating it fresh starts collapsed
      vi.advanceTimersByTime(500)
      emitMainIpc('mt::update-object-tree', {
        type: 'addDir',
        change: { pathname: '/ws/Deleted', name: 'Deleted', isDirectory: true }
      })
      const recreated = store.projectTree?.folders.find((f) => f.pathname === '/ws/Deleted')
      expect(recreated?.isCollapsed).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})
