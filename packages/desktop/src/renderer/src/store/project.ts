import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { ElMessageBox } from 'element-plus'
import { t } from '../i18n'
import {
  SIDEBAR_MOVE_TO_TRASH_KEYS,
  SIDEBAR_TRASH_DIR_CONFIRM_KEYS,
  SIDEBAR_TRASH_FILE_CONFIRM_KEYS,
  pickOsLocaleKey
} from '@shared/platformTerms'
import {
  addFile,
  unlinkFile,
  addDirectory,
  unlinkDirectory,
  resortTree,
  updateFileMtime,
  findFolderNodeByPath
} from './treeCtrl'
import { usePreferencesStore } from './preferences'
import bus from '../bus'
import { create, paste, rename, type FileCreateType, type PasteOptions } from '../util/fileSystem'
import { PATH_SEPARATOR } from '../config'
import notice from '../services/notification'
import { getFileStateFromData } from './help'
import { useLayoutStore } from './layout'
import { useEditorStore } from './editor'
import { debouncedSendBufferedState } from './bufferedState'
import { getDrawioConfiguration } from '../util/drawioConfiguration'
import { getMindMapConfiguration } from '../util/mindmapConfiguration'
import type { TreeNode } from '../components/sideBar/types'
import type { FileChangeDetail, MindMapStructure } from '@shared/types/files'

type ProjectTree = TreeNode
type TreeChange = FileChangeDetail

const isKdbxPath = (pathname: string): boolean => /\.kdbx$/i.test(pathname)
const isKdbxePath = (pathname: string): boolean => /\.kdbxe$/i.test(pathname)

const normalizeProjectRoot = (pathname: string | null | undefined): string => {
  return pathname ? window.path.normalize(pathname) : ''
}

const isProjectPathMatch = (a: string | null | undefined, b: string | null | undefined): boolean => {
  if (!a || !b) return false
  return window.fileUtils?.isSamePathSync
    ? window.fileUtils.isSamePathSync(a, b)
    : normalizeProjectRoot(a) === normalizeProjectRoot(b)
}

const isSameOrDescendantPath = (pathname: string, target: string): boolean => {
  return isProjectPathMatch(pathname, target) || window.fileUtils.isChildOfDirectory(target, pathname)
}

const replacePathPrefix = (pathname: string, src: string, dest: string): string => {
  if (!pathname) return pathname
  if (isProjectPathMatch(pathname, src)) return dest
  if (!window.fileUtils.isChildOfDirectory(src, pathname)) return pathname
  const rel = window.path.relative(src, pathname)
  return rel ? window.path.join(dest, rel) : dest
}

const takeFolderNode = (node: ProjectTree | null | undefined, pathname: string): ProjectTree | null => {
  if (!node) return null
  const idx = node.folders.findIndex((child) => isProjectPathMatch(child.pathname, pathname))
  if (idx >= 0) return node.folders.splice(idx, 1)[0] as ProjectTree
  for (const child of node.folders) {
    const match = takeFolderNode(child as ProjectTree, pathname)
    if (match) return match
  }
  return null
}

const takeFileNode = (
  node: ProjectTree | null | undefined,
  pathname: string
): ProjectTree['files'][number] | null => {
  if (!node) return null
  const idx = node.files.findIndex((child) => isProjectPathMatch(child.pathname, pathname))
  if (idx >= 0) return node.files.splice(idx, 1)[0] ?? null
  for (const child of node.folders) {
    const match = takeFileNode(child as ProjectTree, pathname)
    if (match) return match
  }
  return null
}

const remapFolderPaths = (node: ProjectTree, src: string, dest: string): void => {
  const nextPath = replacePathPrefix(node.pathname, src, dest)
  if (!isProjectPathMatch(nextPath, node.pathname)) {
    node.pathname = nextPath
    node.name = window.path.basename(nextPath) || nextPath
  }
  node.folders.forEach((child) => remapFolderPaths(child as ProjectTree, src, dest))
  node.files.forEach((child) => {
    const nextFile = replacePathPrefix(child.pathname, src, dest)
    if (!isProjectPathMatch(nextFile, child.pathname)) {
      child.pathname = nextFile
      child.name = window.path.basename(nextFile) || nextFile
    }
  })
}

const placeRenamedNodeInTree = (
  tree: ProjectTree,
  src: string,
  dest: string,
  isFile: boolean
): boolean => {
  if (isProjectPathMatch(tree.pathname, src)) {
    remapFolderPaths(tree, src, dest)
    return true
  }
  const parentPath = window.path.dirname(dest)
  const parentNode = findFolderNodeByPath(tree, parentPath)
  if (!parentNode) return false

  if (isFile) {
    const file = takeFileNode(tree, src)
    if (!file) return false
    file.pathname = dest
    file.name = window.path.basename(dest)
    const dupIdx = parentNode.files.findIndex((f) => isProjectPathMatch(f.pathname, dest))
    if (dupIdx >= 0) parentNode.files.splice(dupIdx, 1)
    parentNode.files.push(file)
    return true
  }

  const folder = takeFolderNode(tree, src)
  if (!folder) return false
  remapFolderPaths(folder, src, dest)
  const dupIdx = parentNode.folders.findIndex((f) => isProjectPathMatch(f.pathname, dest))
  if (dupIdx >= 0) parentNode.folders.splice(dupIdx, 1)
  parentNode.folders.push(folder)
  return true
}

const createProjectRoot = (pathname: string): ProjectTree | null => {
  const normalizedPathname = normalizeProjectRoot(pathname)
  if (!normalizedPathname) return null

  let name = window.path.basename(normalizedPathname)
  if (!name) {
    // Root directory such as "/" or "C:\"
    name = normalizedPathname
  }

  return {
    pathname: normalizedPathname,
    name,
    isDirectory: true,
    isFile: false,
    isMarkdown: false,
    folders: [],
    files: []
  }
}

interface BufferedProjectState {
  rootDirectory: string
}

const createBufferedProjectState = (state: unknown): BufferedProjectState => {
  const s = (state || {}) as { rootDirectory?: string; projectTree?: { pathname?: string } }
  return {
    rootDirectory: normalizeProjectRoot(s.rootDirectory || s.projectTree?.pathname)
  }
}

interface OpenProjectOptions {
  scheduleBufferUpdate?: boolean
}

interface CreateCacheEntry {
  dirname: string
  type: 'file' | 'drawing' | 'mindmap' | 'kdbx' | 'directory' | string
  mindMapStructure?: MindMapStructure
}

interface ClipboardEntry {
  type: 'copy' | 'cut' | string
  src: string
  dest?: string
}

interface PendingEvent {
  type: string
  change: TreeChange
}

export const useProjectStore = defineStore('project', () => {
  // Heterogeneous UI state: assigned file nodes, folder nodes, and the empty
  // "no selection" object/null across sidebar components; a single non-`any`
  // union breaks both the assignments and the field reads, so it stays a hatch.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const activeItem = ref<any>({})
  const createCache = ref<CreateCacheEntry | Record<string, never>>({})
  const newFileNameCache = ref<string>('')
  const renameCache = ref<string | null>(null)
  const clipboard = ref<ClipboardEntry | null>(null)
  const projectTree = ref<ProjectTree | null>(null)
  const pendingTreeEvents = ref<PendingEvent[]>([])
  const isWorkspaceScanning = ref<boolean>(false)

  const preferencesStore = usePreferencesStore()

  watch(
    [() => preferencesStore.fileSortBy, () => preferencesStore.fileSortOrder],
    ([sortBy, sortOrder]) => {
      if (projectTree.value) {
        resortTree(projectTree.value, String(sortBy), String(sortOrder))
      }
    }
  )

  const expandedReloadPaths = new Set<string>()

  const collectExpandedFolderPaths = (node: ProjectTree | null | undefined, out: Set<string>): void => {
    if (!node) return
    if (!node.isCollapsed && node.pathname) {
      out.add(normalizeProjectRoot(node.pathname))
    }
    node.folders.forEach((child) => collectExpandedFolderPaths(child as ProjectTree, out))
  }

  function OPEN_PROJECT(
    pathname: string,
    { scheduleBufferUpdate = true }: OpenProjectOptions = {}
  ): void {
    const layoutStore = useLayoutStore()
    const tree = createProjectRoot(pathname)
    if (!tree) return

    const isReloadSameWorkspace =
      !!projectTree.value?.pathname && isProjectPathMatch(projectTree.value.pathname, tree.pathname)

    expandedReloadPaths.clear()
    if (isReloadSameWorkspace) {
      collectExpandedFolderPaths(projectTree.value, expandedReloadPaths)
    }

    projectTree.value = tree
    activeItem.value = tree

    const layout = {
      rightColumn: 'files',
      showSideBar: true
    }
    layoutStore.SET_LAYOUT(layout, { scheduleBufferUpdate })
    layoutStore.DISPATCH_LAYOUT_MENU_ITEMS()

    // Process pending events that arrived before projectTree was initialized.
    for (const event of pendingTreeEvents.value) {
      _processTreeEvent(event.type, event.change)
    }
    pendingTreeEvents.value = []

    if (scheduleBufferUpdate) {
      debouncedSendBufferedState()
    }
  }

  function CREATE_BUFFERED_STATE(): BufferedProjectState {
    return createBufferedProjectState({
      projectTree: projectTree.value
    })
  }

  function RESTORE_BUFFERED_STATE(state: unknown): void {
    const { rootDirectory } = createBufferedProjectState(state)
    if (rootDirectory) {
      if (projectTree.value?.pathname === rootDirectory) return
      OPEN_PROJECT(rootDirectory, { scheduleBufferUpdate: false })
    } else {
      projectTree.value = null
      activeItem.value = {}
      pendingTreeEvents.value = []
      isWorkspaceScanning.value = false
    }
  }

  function LISTEN_FOR_LOAD_PROJECT(): void {
    window.electron.ipcRenderer.on('mt::open-directory', (_e, pathname) => {
      OPEN_PROJECT(String(pathname))
    })
  }

  function LISTEN_FOR_UPDATE_PROJECT(): void {
    window.electron.ipcRenderer.on('mt::workspace-scan-state', (_e, payload) => {
      const { rootPath, scanning } = (payload as { rootPath?: string; scanning?: boolean }) ?? {}
      if (!projectTree.value || !rootPath) {
        isWorkspaceScanning.value = Boolean(scanning)
        return
      }
      if (isProjectPathMatch(projectTree.value.pathname, rootPath)) {
        isWorkspaceScanning.value = Boolean(scanning)
      }
    })
    window.electron.ipcRenderer.on('mt::update-object-tree', (_e, payload) => {
      const { type, change } = (payload as { type: string; change: TreeChange }) ?? {}
      if (!projectTree.value) {
        pendingTreeEvents.value.push({ type, change })
        return
      }
      _processTreeEvent(type, change)
    })
  }

  function _processTreeEvent(type: string, change: TreeChange): void {
    const editorStore = useEditorStore()
    const tree = projectTree.value
    const pathname = change?.pathname
    if (
      tree &&
      pathname &&
      !window.fileUtils.isSamePathSync(pathname, tree.pathname) &&
      !window.fileUtils.isChildOfDirectory(tree.pathname, pathname)
    ) {
      return
    }

    switch (type) {
      case 'add': {
        const { pathname, data, isMarkdown } = change
        addFile(
          projectTree.value!,
          change as Parameters<typeof addFile>[1],
          String(preferencesStore.fileSortBy),
          String(preferencesStore.fileSortOrder)
        )
        const isCode =
          Boolean(change.isCodeFile) ||
          (Boolean(pathname) && Boolean(window.fileUtils?.isCodeOrTextFilePath ? window.fileUtils.isCodeOrTextFilePath(pathname) : false))
        if ((isMarkdown || isCode) && newFileNameCache.value && pathname === newFileNameCache.value) {
          const fileState = getFileStateFromData(data as Record<string, unknown>)
          editorStore.UPDATE_CURRENT_FILE(fileState)
          newFileNameCache.value = ''
        }
        break
      }
      case 'unlink':
        unlinkFile(projectTree.value!, change)
        editorStore.SET_SAVE_STATUS_WHEN_REMOVE(change)
        break
      case 'addDir':
        addDirectory(
          projectTree.value!,
          change as Parameters<typeof addDirectory>[1],
          String(preferencesStore.fileSortBy),
          String(preferencesStore.fileSortOrder)
        )
        if (change.pathname && expandedReloadPaths.has(normalizeProjectRoot(change.pathname))) {
          const addedFolder = findFolderNodeByPath(projectTree.value, change.pathname)
          if (addedFolder) {
            addedFolder.isCollapsed = false
          }
          expandedReloadPaths.delete(normalizeProjectRoot(change.pathname))
        }
        break
      case 'unlinkDir':
        unlinkDirectory(projectTree.value!, change)
        if (change?.pathname) {
          editorStore.CLOSE_TABS_BY_PATH(change.pathname)
        }
        if (
          activeItem.value?.pathname &&
          (window.fileUtils.isSamePathSync(activeItem.value.pathname, change.pathname) ||
            window.fileUtils.isChildOfDirectory(change.pathname, activeItem.value.pathname))
        ) {
          activeItem.value = projectTree.value ?? {}
        }
        break
      case 'change':
        if (change?.mtimeMs !== undefined) {
          updateFileMtime(
            projectTree.value!,
            change as Parameters<typeof updateFileMtime>[1],
            String(preferencesStore.fileSortBy),
            String(preferencesStore.fileSortOrder)
          )
        }
        break
      default:
        if (window.electron?.process?.env?.NODE_ENV === 'development') {
          console.log(`Unknown directory watch type: "${type}"`)
        }
        break
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function CHANGE_ACTIVE_ITEM(item: any): void {
    activeItem.value = item
  }

  function SELECT_FOLDER_BY_PATH(pathname: string | null | undefined): void {
    if (!projectTree.value || !pathname) return
    const folder = findFolderNodeByPath(projectTree.value, pathname)
    if (folder) {
      activeItem.value = folder
    }
  }

  function SELECT_PARENT_FOLDER_FOR_FILE(filePath: string | null | undefined): void {
    if (!projectTree.value || !filePath) return
    const normalizedFile = window.path?.normalize ? window.path.normalize(filePath) : filePath
    const rootPath = window.path?.normalize
      ? window.path.normalize(projectTree.value.pathname)
      : projectTree.value.pathname

    const isChild =
      typeof window.fileUtils?.isChildOfDirectory === 'function'
        ? window.fileUtils.isChildOfDirectory(rootPath, normalizedFile)
        : normalizedFile.startsWith(rootPath)
    const isSame =
      typeof window.fileUtils?.isSamePathSync === 'function'
        ? window.fileUtils.isSamePathSync(rootPath, normalizedFile)
        : rootPath === normalizedFile

    // If the file is NOT inside the workspace, do nothing (do not change current selected folder)
    if (!isChild && !isSame) {
      return
    }

    const parentDir = window.path?.dirname ? window.path.dirname(normalizedFile) : ''
    if (!parentDir) return

    SELECT_FOLDER_BY_PATH(parentDir)
  }

  function CHANGE_CLIPBOARD(data: ClipboardEntry | null): void {
    clipboard.value = data
  }

  function ASK_FOR_OPEN_PROJECT(): void {
    window.electron.ipcRenderer.send('mt::ask-for-open-project-in-sidebar')
  }

  function LISTEN_FOR_SIDEBAR_CONTEXT_MENU(): void {
    bus.on('SIDEBAR::show-in-folder', () => {
      const { pathname } = activeItem.value
      window.electron.shell.showItemInFolder(pathname)
    })
    bus.on('SIDEBAR::share-lan', () => {
      const item = activeItem.value
      if (item && item.pathname) {
        bus.emit('LAN_SHARE::open-create-modal', {
          pathname: item.pathname,
          isDirectory: !!item.isDirectory,
          title: item.name
        })
      }
    })
    bus.on('SIDEBAR::mark-share', () => {
      const item = activeItem.value
      if (item && item.pathname) {
        void import('./markShare').then(({ useMarkShareStore }) => {
          const markShareStore = useMarkShareStore()
          void markShareStore.init()
          markShareStore.openDevicePicker([item.pathname], item.name)
        })
      }
    })
    bus.on('SIDEBAR::copy-path', () => {
      const pathname = activeItem.value?.pathname
      if (pathname) {
        window.electron.clipboard.writeText(pathname)
      }
    })
    bus.on('SIDEBAR::new', (payload: unknown) => {
      const request =
        typeof payload === 'object' && payload !== null
          ? (payload as { type?: unknown; structure?: unknown })
          : { type: payload }
      const type = String(request.type ?? '')
      const { pathname, isDirectory } = activeItem.value || {}
      let dirname = ''
      if (pathname) {
        dirname = isDirectory ? pathname : window.path.dirname(pathname)
      } else if (projectTree.value?.pathname) {
        dirname = projectTree.value.pathname
      }
      if (!dirname) return

      createCache.value = {
        dirname,
        type,
        ...(type === 'mindmap'
          ? { mindMapStructure: (request.structure ?? 'logicalStructure') as MindMapStructure }
          : {})
      }
      bus.emit('SIDEBAR::show-new-input')
    })
    bus.on('SIDEBAR::remove', async () => {
      const item = activeItem.value
      const pathname = item?.pathname as string | undefined
      if (!pathname) return
      const isDirectory = !!item.isDirectory
      const itemName = String(item.name || window.path.basename(pathname))
      try {
        await ElMessageBox.confirm(
          t(
            pickOsLocaleKey(
              isDirectory ? SIDEBAR_TRASH_DIR_CONFIRM_KEYS : SIDEBAR_TRASH_FILE_CONFIRM_KEYS
            ),
            { name: itemName }
          ),
          t(pickOsLocaleKey(SIDEBAR_MOVE_TO_TRASH_KEYS)),
          {
            confirmButtonText: t('common.ok'),
            cancelButtonText: t('common.cancel'),
            confirmButtonClass: 'el-button--danger',
            type: 'warning'
          }
        )
      } catch {
        return
      }

      const editorStore = useEditorStore()
      try {
        const deleted = await window.electron.ipcRenderer.invoke('mt::fs-trash-item', pathname)
        if (deleted === false) return
        editorStore.CLOSE_TABS_BY_PATH(pathname)
        if (projectTree.value) {
          if (isDirectory) {
            unlinkDirectory(projectTree.value, { pathname })
          } else {
            unlinkFile(projectTree.value, { pathname })
          }
        }
        if (activeItem.value?.pathname && isSameOrDescendantPath(activeItem.value.pathname, pathname)) {
          activeItem.value = projectTree.value ?? {}
        }
        if (clipboard.value?.src && isSameOrDescendantPath(clipboard.value.src, pathname)) {
          clipboard.value = null
        }
        const cc = createCache.value as CreateCacheEntry
        if (cc?.dirname && isSameOrDescendantPath(cc.dirname, pathname)) {
          createCache.value = {}
        }
      } catch (err) {
        notice.notify({
          title: 'Error while deleting',
          type: 'error',
          message: err instanceof Error ? err.message : String(err)
        })
      }
    })
    bus.on('SIDEBAR::copy-cut', (type: unknown) => {
      const { pathname: src } = activeItem.value || {}
      if (!src) return
      clipboard.value = { type: String(type), src }
    })
    bus.on('SIDEBAR::paste', () => {
      const cb = clipboard.value
      const { pathname, isDirectory } = activeItem.value || {}
      let dirname = ''
      if (pathname) {
        dirname = isDirectory ? pathname : window.path.dirname(pathname)
      } else if (projectTree.value?.pathname) {
        dirname = projectTree.value.pathname
      }
      if (cb && cb.src && dirname) {
        const editorStore = useEditorStore()
        const src = cb.src
        cb.dest = dirname + PATH_SEPARATOR + window.path.basename(cb.src)
        const dest = cb.dest

        if (window.path.normalize(src) === window.path.normalize(dest)) {
          notice.notify({
            title: 'Paste Forbidden',
            type: 'warning',
            message: 'Source and destination must not be the same.'
          })
          return
        }

        const pathMoveSnapshot =
          cb.type === 'cut' ? editorStore.SNAPSHOT_PATH_MOVE_STATE(src) : undefined
        paste(cb as PasteOptions)
          .then(() => {
            if (cb.type === 'cut') {
              editorStore.UPDATE_PATHS_AFTER_MOVE({
                src,
                dest,
                snapshot: pathMoveSnapshot
              })
            }
            clipboard.value = null
          })
          .catch((err) => {
            notice.notify({
              title: 'Error while pasting',
              type: 'error',
              message: err instanceof Error ? err.message : String(err)
            })
          })
      }
    })
    bus.on('SIDEBAR::rename', () => {
      const { pathname } = activeItem.value
      renameCache.value = pathname
      bus.emit('SIDEBAR::show-rename-input')
    })
  }

  async function CREATE_FILE_DIRECTORY(name: string): Promise<void> {
    const cache = createCache.value as CreateCacheEntry
    const { dirname, type } = cache
    createCache.value = {}

    if (!dirname || !type) {
      return
    }

    const mindMapStructure = cache.mindMapStructure ?? 'logicalStructure'
    const inputName = name.trim()
    if (!inputName) {
      return
    }

    let fileType: FileCreateType = 'directory'
    let storedName = inputName

    if (type === 'file') {
      fileType = 'file'
      const isCode = window.fileUtils?.isCodeOrTextFileName ? window.fileUtils.isCodeOrTextFileName(storedName) : false
      if (!window.fileUtils.hasMarkdownExtension(storedName) && !isCode) {
        storedName += '.md'
      }
    } else if (type === 'drawing') {
      fileType = 'file'
      if (!storedName.toLowerCase().endsWith('.drawio')) {
        storedName += '.drawio'
      }
    } else if (type === 'mindmap') {
      fileType = 'file'
      if (!storedName.toLowerCase().endsWith('.smm')) {
        storedName += '.smm'
      }
    } else if (type === 'kdbx') {
      fileType = 'file'
      if (!storedName.toLowerCase().endsWith('.kdbx')) {
        storedName += '.kdbx'
      }
    } else {
      fileType = 'directory'
    }

    const fullName = dirname.endsWith('/') ? `${dirname}${storedName}` : `${dirname}/${storedName}`

    // Creating over an existing path would silently overwrite it (outputFile
    // truncates). Refuse instead of destroying the existing file (#1946).
    if (await window.fileUtils.pathExists(fullName)) {
      notice.notify({
        title: 'Error in Side Bar',
        type: 'error',
        message: `A ${type} named "${storedName}" already exists in this folder.`
      })
      return
    }

    if (type === 'kdbx') {
      bus.emit('KDBX::create-request', { filePath: fullName })
      return
    }

    create(fullName, fileType)
      .then(() => {
        if (type === 'file') {
          newFileNameCache.value = fullName
        } else if (type === 'drawing') {
          return window.electron.ipcRenderer.invoke(
            'mt::drawio::open',
            fullName,
            getDrawioConfiguration()
          )
        } else if (type === 'mindmap') {
          return window.electron.ipcRenderer.invoke(
            'mt::mindmap::open',
            fullName,
            {
              ...getMindMapConfiguration(),
              initialStructure: mindMapStructure
            }
          )
        }
      })
      .catch((err) => {
        notice.notify({
          title: 'Error in Side Bar',
          type: 'error',
          message: err instanceof Error ? err.message : String(err)
        })
      })
  }

  function RENAME_IN_SIDEBAR(name: string): void {
    const editorStore = useEditorStore()
    const src = renameCache.value
    if (!src) return
    let nextName = name.trim()
    if (!nextName) {
      renameCache.value = null
      return
    }
    if (/\.drawio$/i.test(src) && !/\.drawio$/i.test(nextName)) {
      nextName += '.drawio'
    } else if (/\.smm$/i.test(src) && !/\.smm$/i.test(nextName)) {
      nextName += '.smm'
    } else if (isKdbxPath(src) && !/\.kdbx$/i.test(nextName)) {
      nextName += '.kdbx'
    } else if (isKdbxePath(src) && !/\.kdbxe$/i.test(nextName)) {
      nextName += '.kdbxe'
    }
    const dirname = window.path.dirname(src)
    const dest = window.path.join(dirname, nextName)
    if (isProjectPathMatch(src, dest)) {
      renameCache.value = null
      return
    }
    const isRootRename = projectTree.value?.pathname
      ? isProjectPathMatch(projectTree.value.pathname, src)
      : false
    const isFileNode = !!activeItem.value?.isFile
    rename(src, dest)
      .then(() => {
        if (projectTree.value) {
          placeRenamedNodeInTree(projectTree.value, src, dest, isFileNode)
          resortTree(
            projectTree.value,
            String(preferencesStore.fileSortBy),
            String(preferencesStore.fileSortOrder)
          )
        }
        if (activeItem.value?.pathname) {
          activeItem.value.pathname = replacePathPrefix(activeItem.value.pathname, src, dest)
          activeItem.value.name = window.path.basename(activeItem.value.pathname)
        }
        if (clipboard.value?.src) {
          clipboard.value = {
            ...clipboard.value,
            src: replacePathPrefix(clipboard.value.src, src, dest),
            dest: clipboard.value.dest ? replacePathPrefix(clipboard.value.dest, src, dest) : undefined
          }
        }
        renameCache.value = null
        editorStore.RENAME_IF_NEEDED({ src, dest })
        window.electron.ipcRenderer.send('mt::sidebar-path-renamed', { src, dest })
        window.electron.ipcRenderer.send('mt::workspace-path-renamed', { src, dest })
        window.electron.ipcRenderer.send('mt::github-desktop::workspace-path-renamed', { src, dest })
        if (isRootRename) {
          pendingTreeEvents.value = []
          const { windowId } = window.marktextpro?.env ?? {}
          const editorWindowId = Number(windowId)
          if (Number.isFinite(editorWindowId)) {
            window.electron.ipcRenderer.send('mt::open-directory-in-window', editorWindowId, dest)
          }
        }
      })
      .catch((err) => {
        renameCache.value = null
        notice.notify({
          title: 'Error while renaming',
          type: 'error',
          message: err instanceof Error ? err.message : String(err)
        })
      })
  }

  function OPEN_SETTING_WINDOW(): void {
    window.electron.ipcRenderer.send('mt::open-setting-window')
  }

  return {
    activeItem,
    createCache,
    newFileNameCache,
    renameCache,
    clipboard,
    projectTree,
    pendingTreeEvents,
    isWorkspaceScanning,
    OPEN_PROJECT,
    CREATE_BUFFERED_STATE,
    RESTORE_BUFFERED_STATE,
    LISTEN_FOR_LOAD_PROJECT,
    LISTEN_FOR_UPDATE_PROJECT,
    CHANGE_ACTIVE_ITEM,
    SELECT_FOLDER_BY_PATH,
    SELECT_PARENT_FOLDER_FOR_FILE,
    CHANGE_CLIPBOARD,
    ASK_FOR_OPEN_PROJECT,
    LISTEN_FOR_SIDEBAR_CONTEXT_MENU,
    CREATE_FILE_DIRECTORY,
    RENAME_IN_SIDEBAR,
    OPEN_SETTING_WINDOW
  }
})
