import { computed, defineComponent, h, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { ElButton, ElIcon, ElMessageBox } from 'element-plus'
import { showTopNotice } from '../util/topNotice'
import { Check, Close, Folder, Search } from '@element-plus/icons-vue'
import './sidebarTransferDialogs.css'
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
import {
  create,
  inspectPaste,
  pasteWithMerge,
  rename,
  type FileCreateType,
  type PasteType
} from '../util/fileSystem'
import { getUniqueId } from '../util'
import { PATH_SEPARATOR } from '../config'
import notice from '../services/notification'
import { getFileStateFromData } from './help'
import { useLayoutStore } from './layout'
import { useEditorStore } from './editor'
import { debouncedSendBufferedState } from './bufferedState'
import { getDrawioConfiguration } from '../util/drawioConfiguration'
import { getMindMapConfiguration } from '../util/mindmapConfiguration'
import type { TreeNode } from '../components/sideBar/types'
import type {
  FileChangeDetail,
  MindMapStructure,
  PasteConflictItem,
  PasteConflictResolution
} from '@shared/types/files'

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

const joinProjectPath = (dir: string, name: string): string => {
  if (typeof window.path?.join === 'function') {
    return window.path.join(dir, name)
  }
  const sep = PATH_SEPARATOR || '/'
  return dir.endsWith(sep) || dir.endsWith('/') || dir.endsWith('\\')
    ? `${dir}${name}`
    : `${dir}${sep}${name}`
}

const replacePathPrefix = (pathname: string, src: string, dest: string): string => {
  if (!pathname) return pathname
  if (isProjectPathMatch(pathname, src)) return dest
  if (!window.fileUtils.isChildOfDirectory(src, pathname)) return pathname
  const rel = window.path.relative(src, pathname)
  return rel ? joinProjectPath(dest, rel) : dest
}

const findTreeNodeByPath = (
  node: ProjectTree | null | undefined,
  pathname: string
): ProjectTree | ProjectTree['files'][number] | null => {
  if (!node || !pathname) return null
  if (isProjectPathMatch(node.pathname, pathname)) return node
  for (const file of node.files) {
    if (isProjectPathMatch(file.pathname, pathname)) return file
  }
  for (const folder of node.folders) {
    const match = findTreeNodeByPath(folder as ProjectTree, pathname)
    if (match) return match
  }
  return null
}

const findExactFolderNodeByPath = (
  node: ProjectTree | null | undefined,
  pathname: string
): ProjectTree | null => {
  const match = findTreeNodeByPath(node, pathname)
  return match && match.isDirectory ? (match as ProjectTree) : null
}

const cloneFileNodeWithDest = (
  file: ProjectTree['files'][number],
  dest: string
): ProjectTree['files'][number] => ({
  ...file,
  id: getUniqueId(),
  pathname: dest,
  name: window.path.basename(dest) || file.name
})

const cloneFolderNodeWithPrefix = (
  node: ProjectTree,
  src: string,
  dest: string
): ProjectTree => {
  const nextPath = replacePathPrefix(node.pathname, src, dest)
  return {
    ...node,
    id: getUniqueId(),
    pathname: nextPath,
    name: window.path.basename(nextPath) || node.name,
    folders: node.folders.map((child) => cloneFolderNodeWithPrefix(child as ProjectTree, src, dest)),
    files: node.files.map((child) =>
      cloneFileNodeWithDest(child, replacePathPrefix(child.pathname, src, dest))
    )
  }
}

const formatPasteError = (err: unknown): string => {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '')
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

const ensureExactFolderNodeByPath = (
  tree: ProjectTree | null | undefined,
  pathname: string
): ProjectTree | null => {
  if (!tree || !pathname) return null
  const existing = findExactFolderNodeByPath(tree, pathname)
  if (existing) return existing
  if (!isSameOrDescendantPath(pathname, tree.pathname)) return null

  const rel = window.path.relative(tree.pathname, pathname)
  if (!rel) return tree
  const segments = rel.split(/[\\/]+/).filter(Boolean)
  let current: ProjectTree = tree
  let currentPath = tree.pathname
  for (const segment of segments) {
    currentPath = joinProjectPath(currentPath, segment)
    let next = current.folders.find((child) => isProjectPathMatch(child.pathname, currentPath)) as
      | ProjectTree
      | undefined
    if (!next) {
      next = {
        id: getUniqueId(),
        pathname: currentPath,
        name: segment,
        isCollapsed: false,
        isDirectory: true,
        isFile: false,
        isMarkdown: false,
        folders: [],
        files: []
      }
      current.folders.push(next)
    }
    current = next
  }
  return current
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
  const parentNode = ensureExactFolderNodeByPath(tree, parentPath)
  if (!parentNode) return false
  if (parentNode !== tree && parentNode.isCollapsed) {
    parentNode.isCollapsed = false
  }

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

const placeCopiedNodeInTree = (
  tree: ProjectTree,
  src: string,
  dest: string,
  fallbackIsDirectory?: boolean
): boolean => {
  const parentPath = window.path.dirname(dest)
  const parentNode = ensureExactFolderNodeByPath(tree, parentPath)
  if (!parentNode) return false
  if (parentNode !== tree && parentNode.isCollapsed) {
    parentNode.isCollapsed = false
  }

  const sourceNode = findTreeNodeByPath(tree, src)
  const isDirectory = sourceNode ? sourceNode.isDirectory : Boolean(fallbackIsDirectory)

  if (isDirectory) {
    const clonedFolder: ProjectTree =
      sourceNode && sourceNode.isDirectory
        ? cloneFolderNodeWithPrefix(sourceNode as ProjectTree, src, dest)
        : {
            id: getUniqueId(),
            pathname: dest,
            name: window.path.basename(dest) || dest,
            isCollapsed: true,
            isDirectory: true,
            isFile: false,
            isMarkdown: false,
            folders: [],
            files: []
          }
    const dupIdx = parentNode.folders.findIndex((f) => isProjectPathMatch(f.pathname, dest))
    if (dupIdx >= 0) parentNode.folders.splice(dupIdx, 1)
    parentNode.folders.push(clonedFolder)
    return true
  }

  const destName = window.path.basename(dest) || dest
  const clonedFile: ProjectTree['files'][number] =
    sourceNode && sourceNode.isFile
      ? cloneFileNodeWithDest(sourceNode, dest)
      : {
          id: getUniqueId(),
          pathname: dest,
          name: destName,
          isDirectory: false,
          isFile: true,
          isMarkdown: window.fileUtils?.hasMarkdownExtension
            ? window.fileUtils.hasMarkdownExtension(destName)
            : false
        }
  const dupIdx = parentNode.files.findIndex((f) => isProjectPathMatch(f.pathname, dest))
  if (dupIdx >= 0) parentNode.files.splice(dupIdx, 1)
  parentNode.files.push(clonedFile)
  return true
}

type PasteConflictChoice = PasteConflictResolution | 'cancel'

const showSidebarToast = (
  type: 'success' | 'info' | 'warning' | 'error',
  message: string
): void => {
  showTopNotice({
    type,
    message,
    duration: 3000
  })
}

export interface MoveTargetDirectoryOption {
  pathname: string
  name: string
  relativeLabel: string
  depth: number
  isRoot: boolean
  isCurrentParent: boolean
  disabled: boolean
}

/**
 * Collect all selectable project directories (workspace root + recursive subdirectories)
 * for moving `src`, excluding `src` itself and all of its recursive subdirectories
 * to prevent self/descendant cycles.
 */
export const collectMovableTargetDirectories = (
  tree: ProjectTree | null | undefined,
  src: string
): MoveTargetDirectoryOption[] => {
  if (!tree || !src) return []
  const srcParent = window.path.dirname(src)
  const options: MoveTargetDirectoryOption[] = []

  const visit = (node: ProjectTree, depth: number): void => {
    if (isSameOrDescendantPath(node.pathname, src)) {
      return
    }
    const isRoot = depth === 0
    const isCurrentParent = isProjectPathMatch(node.pathname, srcParent)
    const rel = isRoot ? '' : window.path.relative(tree.pathname, node.pathname)
    options.push({
      pathname: node.pathname,
      name: node.name || window.path.basename(node.pathname) || node.pathname,
      relativeLabel: isRoot ? node.name || tree.pathname : rel || node.name,
      depth,
      isRoot,
      isCurrentParent,
      disabled: isCurrentParent
    })
    for (const child of node.folders) {
      visit(child as ProjectTree, depth + 1)
    }
  }

  visit(tree, 0)
  return options
}

const promptMoveTargetDirectory = async ({
  itemName,
  targets
}: {
  itemName: string
  targets: MoveTargetDirectoryOption[]
}): Promise<string | null> => {
  return new Promise<string | null>((resolve) => {
    let settled = false
    const settle = (targetPath: string | null) => {
      if (settled) return
      settled = true
      resolve(targetPath)
      ElMessageBox.close()
    }

    const MoveTargetDialog = defineComponent({
      name: 'SidebarMoveTargetDialog',
      setup() {
        const filterQuery = ref('')
        const selectedPath = ref('')
        const filteredTargets = computed(() => {
          const q = filterQuery.value.trim().toLowerCase()
          if (!q) return targets
          return targets.filter(
            (item) =>
              item.name.toLowerCase().includes(q) || item.relativeLabel.toLowerCase().includes(q)
          )
        })
        const selectedOption = computed(() =>
          targets.find((item) => !item.disabled && item.pathname === selectedPath.value)
        )

        return () =>
          h('div', { class: 'mt-move-dialog' }, [
            h('div', { class: 'mt-move-search' }, [
              h('span', { class: 'mt-move-search-icon' }, [
                h(ElIcon, { size: 15 }, () => h(Search))
              ]),
              h('input', {
                type: 'text',
                class: 'mt-move-search-input',
                value: filterQuery.value,
                placeholder: t('sideBar.moveTo.searchPlaceholder'),
                onInput: (e: Event) => {
                  filterQuery.value = (e.target as HTMLInputElement).value
                }
              }),
              filterQuery.value
                ? h(
                    'button',
                    {
                      type: 'button',
                      class: 'mt-move-search-clear',
                      onClick: () => {
                        filterQuery.value = ''
                      }
                    },
                    [h(ElIcon, { size: 12 }, () => h(Close))]
                  )
                : null
            ]),
            h(
              'div',
              {
                role: 'listbox',
                class: 'mt-move-tree'
              },
              filteredTargets.value.length === 0
                ? [h('div', { class: 'mt-move-empty' }, t('sideBar.moveTo.emptySearch'))]
                : filteredTargets.value.map((item) => {
                    const isSelected = !item.disabled && selectedPath.value === item.pathname
                    const padLeft = filterQuery.value.trim() ? 12 : 12 + item.depth * 20
                    return h(
                      'div',
                      {
                        key: item.pathname,
                        role: 'option',
                        'aria-selected': isSelected,
                        'aria-disabled': item.disabled,
                        'data-pathname': item.pathname,
                        title: item.pathname,
                        class: [
                          'mt-move-row',
                          item.disabled ? 'is-disabled' : 'is-enabled',
                          isSelected ? 'is-selected' : ''
                        ].join(' '),
                        style: `padding-left:${padLeft}px;`,
                        onClick: () => {
                          if (!item.disabled) {
                            selectedPath.value = item.pathname
                          }
                        },
                        onDblclick: () => {
                          if (!item.disabled) {
                            settle(item.pathname)
                          }
                        }
                      },
                      [
                        h('span', { class: 'mt-move-row-main' }, [
                          h('span', { class: 'mt-move-folder-icon' }, [
                            h(ElIcon, { size: 16 }, () => h(Folder))
                          ]),
                          h('span', { class: 'mt-move-row-name' }, item.name),
                          item.isRoot
                            ? h('span', { class: 'mt-move-tag is-root' }, t('sideBar.moveTo.rootTag'))
                            : null
                        ]),
                        h('span', { class: 'mt-move-row-meta' }, [
                          !item.isRoot && filterQuery.value.trim()
                            ? h('span', { class: 'mt-move-rel' }, item.relativeLabel)
                            : null,
                          item.isCurrentParent
                            ? h('span', { class: 'mt-move-tag' }, t('sideBar.moveTo.currentTag'))
                            : null,
                          isSelected
                            ? h('span', { class: 'mt-move-check' }, [
                                h(ElIcon, { size: 15 }, () => h(Check))
                              ])
                            : null
                        ])
                      ]
                    )
                  })
            ),
            h('div', { class: 'mt-move-footer' }, [
              h(
                'span',
                {
                  class: 'mt-move-preview',
                  title: selectedOption.value?.pathname || ''
                },
                selectedOption.value ? selectedOption.value.relativeLabel : ''
              ),
              h('div', { class: 'mt-move-actions' }, [
                h(
                  ElButton,
                  { size: 'small', text: true, onClick: () => settle(null) },
                  () => t('common.cancel')
                ),
                h(
                  ElButton,
                  {
                    type: 'primary',
                    size: 'small',
                    disabled: !selectedPath.value,
                    onClick: () => {
                      if (selectedPath.value) {
                        settle(selectedPath.value)
                      }
                    }
                  },
                  () => t('sideBar.moveTo.confirm')
                )
              ])
            ])
          ])
      }
    })

    ElMessageBox({
      title: t('sideBar.moveTo.titleWithName', { name: itemName }),
      message: h(MoveTargetDialog),
      customClass: 'mt-transfer-message-box',
      showConfirmButton: false,
      showCancelButton: false,
      showClose: true,
      closeOnClickModal: false,
      callback: () => settle(null)
    }).catch(() => settle(null))
  })
}

const promptPasteConflictResolution = async ({
  conflicts,
  mergedFolder,
  allowOverwrite = true
}: {
  conflicts: PasteConflictItem[]
  mergedFolder: boolean
  allowOverwrite?: boolean
}): Promise<PasteConflictChoice> => {
  const previewLimit = 5
  const previewItems = conflicts.slice(0, previewLimit)
  const remainingCount = conflicts.length - previewItems.length
  const conflictCount = Math.max(1, conflicts.length)

  return new Promise<PasteConflictChoice>((resolve) => {
    let settled = false
    const settle = (choice: PasteConflictChoice) => {
      if (settled) return
      settled = true
      resolve(choice)
      ElMessageBox.close()
    }

    const introText = mergedFolder
      ? t('sideBar.paste.conflictMergedIntro', { count: conflicts.length })
      : allowOverwrite
        ? t('sideBar.paste.conflictSingleIntro', { name: conflicts[0]?.relativePath || '' })
        : t('sideBar.paste.conflictSameDirIntro', { name: conflicts[0]?.relativePath || '' })

    const strategyOptions: Array<{
      value: PasteConflictResolution
      label: string
      danger?: boolean
    }> = [
      { value: 'rename', label: t('sideBar.paste.actionRename') },
      { value: 'skip', label: t('sideBar.paste.actionSkip') },
      ...(allowOverwrite
        ? [{ value: 'overwrite' as const, label: t('sideBar.paste.actionOverwrite'), danger: true }]
        : [])
    ]

    const ConflictDialog = defineComponent({
      name: 'SidebarConflictDialog',
      setup() {
        const selectedStrategy = ref<PasteConflictResolution>('rename')

        const strategyTipText = computed(() => {
          if (selectedStrategy.value === 'skip') {
            return t('sideBar.paste.conflictTipSkip')
          }
          if (selectedStrategy.value === 'overwrite') {
            return t('sideBar.paste.conflictTipOverwrite', { count: conflictCount })
          }
          return t('sideBar.paste.conflictTipRename')
        })

        return () =>
          h('div', { class: 'mt-conflict-dialog' }, [
            h('p', { class: 'mt-conflict-intro' }, introText),
            conflicts.length > 0
              ? h(
                  'ul',
                  { class: 'mt-conflict-list' },
                  [
                    ...previewItems.map((item) =>
                      h('li', { key: item.relativePath }, item.relativePath)
                    ),
                    ...(remainingCount > 0
                      ? [
                          h(
                            'li',
                            { class: 'mt-conflict-more' },
                            t('sideBar.paste.conflictMoreItems', { count: remainingCount })
                          )
                        ]
                      : [])
                  ]
                )
              : null,
            h('div', { class: 'mt-conflict-strategy-row' }, [
              h(
                'span',
                { class: 'mt-conflict-strategy-label' },
                t('sideBar.paste.conflictStrategyLabel')
              ),
              h(
                'div',
                { role: 'radiogroup', class: 'mt-conflict-strategy-group' },
                strategyOptions.map((opt) =>
                  h(
                    'button',
                    {
                      key: opt.value,
                      type: 'button',
                      role: 'radio',
                      'aria-checked': selectedStrategy.value === opt.value,
                      'data-strategy': opt.value,
                      class: [
                        'mt-conflict-strategy-btn',
                        opt.danger ? 'is-danger' : '',
                        selectedStrategy.value === opt.value ? 'is-active' : ''
                      ]
                        .filter(Boolean)
                        .join(' '),
                      onClick: () => {
                        selectedStrategy.value = opt.value
                      }
                    },
                    opt.label
                  )
                )
              )
            ]),
            h(
              'div',
              { class: `mt-conflict-tip strategy-${selectedStrategy.value}` },
              strategyTipText.value
            ),
            h('div', { class: 'mt-conflict-footer' }, [
              h(
                ElButton,
                { size: 'small', text: true, onClick: () => settle('cancel') },
                () => t('common.cancel')
              ),
              h(
                ElButton,
                {
                  type: selectedStrategy.value === 'overwrite' ? 'danger' : 'primary',
                  size: 'small',
                  onClick: () => settle(selectedStrategy.value)
                },
                () => t('common.ok')
              )
            ])
          ])
      }
    })

    ElMessageBox({
      title: t('sideBar.paste.conflictTitle'),
      message: h(ConflictDialog),
      customClass: 'mt-transfer-message-box',
      showConfirmButton: false,
      showCancelButton: false,
      showClose: true,
      closeOnClickModal: false,
      callback: () => settle('cancel')
    }).catch(() => settle('cancel'))
  })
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
  isDirectory?: boolean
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
  const revealRequest = ref<{ pathname: string; nonce: number } | null>(null)
  let revealNonce = 0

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
  let expandedReloadCleanupTimer: ReturnType<typeof setTimeout> | null = null

  const cancelExpandedReloadCleanup = (): void => {
    if (expandedReloadCleanupTimer !== null) {
      clearTimeout(expandedReloadCleanupTimer)
      expandedReloadCleanupTimer = null
    }
  }

  const scheduleExpandedReloadCleanup = (): void => {
    cancelExpandedReloadCleanup()
    if (expandedReloadPaths.size === 0 || isWorkspaceScanning.value) return
    // chokidar's `ready` event (scanning=false) can fire while async stat() calls
    // for trailing add/addDir events are still in flight; wait briefly before
    // pruning deleted folders that never re-appeared.
    expandedReloadCleanupTimer = setTimeout(() => {
      expandedReloadCleanupTimer = null
      if (!isWorkspaceScanning.value) {
        expandedReloadPaths.clear()
      }
    }, 400)
  }

  const collectExpandedFolderPaths = (node: ProjectTree | null | undefined, out: Set<string>): void => {
    if (!node) return
    if (!node.isCollapsed && node.pathname) {
      out.add(normalizeProjectRoot(node.pathname))
    }
    node.folders.forEach((child) => collectExpandedFolderPaths(child as ProjectTree, out))
  }

  const isExpandedReloadPath = (pathname: string): boolean => {
    if (!pathname || expandedReloadPaths.size === 0) return false
    const normalized = normalizeProjectRoot(pathname)
    if (expandedReloadPaths.has(normalized)) return true
    for (const candidate of expandedReloadPaths) {
      if (isProjectPathMatch(candidate, normalized)) return true
    }
    return false
  }

  const removeExpandedReloadPathsUnder = (pathname: string): void => {
    if (!pathname || expandedReloadPaths.size === 0) return
    for (const candidate of Array.from(expandedReloadPaths)) {
      if (isSameOrDescendantPath(candidate, pathname)) {
        expandedReloadPaths.delete(candidate)
      }
    }
  }

  const restoreExpandedFoldersAlongPath = (
    tree: ProjectTree | null | undefined,
    pathname: string | undefined,
    includeSelf: boolean
  ): void => {
    if (!tree || !pathname || expandedReloadPaths.size === 0) return
    let cursor = includeSelf ? pathname : window.path.dirname(pathname)
    while (cursor) {
      if (isExpandedReloadPath(cursor)) {
        const folder = findExactFolderNodeByPath(tree, cursor)
        if (folder && folder.isCollapsed) {
          folder.isCollapsed = false
        }
      }
      if (isProjectPathMatch(cursor, tree.pathname)) break
      const parent = window.path.dirname(cursor)
      if (!parent || isProjectPathMatch(parent, cursor)) break
      cursor = parent
    }
    if (!isWorkspaceScanning.value && expandedReloadPaths.size > 0) {
      scheduleExpandedReloadCleanup()
    }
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

    cancelExpandedReloadCleanup()
    if (isReloadSameWorkspace) {
      const hasLoadedNodes =
        projectTree.value!.folders.length > 0 || projectTree.value!.files.length > 0
      if (!isWorkspaceScanning.value || hasLoadedNodes) {
        expandedReloadPaths.clear()
      }
      collectExpandedFolderPaths(projectTree.value, expandedReloadPaths)
    } else {
      expandedReloadPaths.clear()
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
      const nextScanning = Boolean(scanning)
      if (!projectTree.value || !rootPath || isProjectPathMatch(projectTree.value.pathname, rootPath)) {
        isWorkspaceScanning.value = nextScanning
        if (nextScanning) {
          cancelExpandedReloadCleanup()
        } else {
          scheduleExpandedReloadCleanup()
        }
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
    window.electron.ipcRenderer.on('mt::fast-note-created', (_e, payload) => {
      const { filePath, targetDir, workspaceRoot, birthTime, mtimeMs } =
        (payload as {
          filePath?: string
          targetDir?: string
          workspaceRoot?: string
          birthTime?: number
          mtimeMs?: number
        }) ?? {}
      if (!projectTree.value || !filePath || !targetDir || !workspaceRoot) return
      if (!isProjectPathMatch(projectTree.value.pathname, workspaceRoot)) return

      const sortBy = String(preferencesStore.fileSortBy)
      const sortOrder = String(preferencesStore.fileSortOrder)
      addDirectory(
        projectTree.value,
        { pathname: targetDir, birthTime, mtimeMs },
        sortBy,
        sortOrder
      )
      const filename = window.path.basename(filePath)
      addFile(
        projectTree.value,
        {
          pathname: filePath,
          name: filename,
          birthTime,
          mtimeMs,
          size: 0,
          isDirectory: false,
          isFile: true,
          isMarkdown: true
        },
        sortBy,
        sortOrder
      )

      let cursor = targetDir
      while (cursor && !isProjectPathMatch(cursor, projectTree.value.pathname)) {
        const folder = findExactFolderNodeByPath(projectTree.value, cursor)
        if (folder) {
          folder.isCollapsed = false
        }
        const parent = window.path.dirname(cursor)
        if (!parent || isProjectPathMatch(parent, cursor)) break
        cursor = parent
      }

      const createdNode = findTreeNodeByPath(projectTree.value, filePath)
      if (createdNode) {
        activeItem.value = createdNode
      }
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
        if (pathname) {
          restoreExpandedFoldersAlongPath(projectTree.value, pathname, false)
        }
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
        if (change.pathname) {
          restoreExpandedFoldersAlongPath(projectTree.value, change.pathname, true)
        }
        break
      case 'unlinkDir':
        unlinkDirectory(projectTree.value!, change)
        if (change?.pathname) {
          removeExpandedReloadPathsUnder(change.pathname)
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

  function REVEAL_FILE_IN_TREE(filePath: string | null | undefined): boolean {
    if (!projectTree.value || !filePath) return false
    const normalizedFile = normalizeProjectRoot(filePath)
    const rootPath = normalizeProjectRoot(projectTree.value.pathname)
    if (!isSameOrDescendantPath(normalizedFile, rootPath)) return false

    const expandAncestors = (node: ProjectTree): boolean => {
      if (node.files.some((file) => isProjectPathMatch(file.pathname, normalizedFile))) {
        if (node.isCollapsed) node.isCollapsed = false
        return true
      }
      for (const folder of node.folders) {
        const child = folder as ProjectTree
        if (isProjectPathMatch(child.pathname, normalizedFile)) {
          if (node.isCollapsed) node.isCollapsed = false
          return true
        }
        if (expandAncestors(child)) {
          if (node.isCollapsed) node.isCollapsed = false
          return true
        }
      }
      return false
    }

    expandAncestors(projectTree.value)
    const targetNode = findTreeNodeByPath(projectTree.value, normalizedFile)
    if (targetNode) {
      activeItem.value = targetNode
    }
    revealRequest.value = { pathname: normalizedFile, nonce: ++revealNonce }
    return true
  }

  function CHANGE_CLIPBOARD(data: ClipboardEntry | null): void {
    clipboard.value = data
  }

  function ASK_FOR_OPEN_PROJECT(): void {
    window.electron.ipcRenderer.send('mt::ask-for-open-project-in-sidebar')
  }

  function syncMovedPathState({
    src,
    dest,
    isFileNode,
    pathMoveSnapshot,
    syncClipboard = false
  }: {
    src: string
    dest: string
    isFileNode: boolean
    pathMoveSnapshot?: ReturnType<ReturnType<typeof useEditorStore>['SNAPSHOT_PATH_MOVE_STATE']>
    syncClipboard?: boolean
  }): void {
    const editorStore = useEditorStore()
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
    const cc = createCache.value as CreateCacheEntry
    if (cc?.dirname) {
      createCache.value = {
        ...cc,
        dirname: replacePathPrefix(cc.dirname, src, dest)
      }
    }
    if (renameCache.value) {
      renameCache.value = replacePathPrefix(renameCache.value, src, dest)
    }
    if (syncClipboard && clipboard.value?.src) {
      clipboard.value = {
        ...clipboard.value,
        src: replacePathPrefix(clipboard.value.src, src, dest),
        dest: clipboard.value.dest ? replacePathPrefix(clipboard.value.dest, src, dest) : undefined
      }
    }
    editorStore.UPDATE_PATHS_AFTER_MOVE({
      src,
      dest,
      snapshot: pathMoveSnapshot
    })
    window.electron.ipcRenderer.send('mt::sidebar-path-renamed', { src, dest })
    window.electron.ipcRenderer.send('mt::workspace-path-renamed', { src, dest })
    window.electron.ipcRenderer.send('mt::github-desktop::workspace-path-renamed', { src, dest })
  }

  async function executeSidebarTransfer({
    type: pasteType,
    src,
    targetDir,
    fallbackIsDirectory = false,
    clearClipboardOnSuccess = false
  }: {
    type: PasteType
    src: string
    targetDir: string
    fallbackIsDirectory?: boolean
    clearClipboardOnSuccess?: boolean
  }): Promise<void> {
    const editorStore = useEditorStore()
    const itemName = window.path.basename(src) || src
    const dest = joinProjectPath(targetDir, itemName)
    const isMoveAction = pasteType === 'cut'

    if (isMoveAction && isProjectPathMatch(src, dest)) {
      showSidebarToast('warning', t('sideBar.paste.samePath'))
      return
    }

    if (isSameOrDescendantPath(targetDir, src)) {
      showSidebarToast('warning', t('sideBar.paste.intoDescendant'))
      return
    }

    try {
      let resolution: PasteConflictResolution | undefined
      const inspection = await inspectPaste({ src, dest })

      if (inspection) {
        if (!inspection.srcExists) {
          showSidebarToast('error', t('sideBar.paste.sourceNotFound', { name: itemName }))
          return
        }

        if (inspection.conflicts.length > 0) {
          // Copying a file or folder directly back into its own parent folder auto-creates
          // a numbered duplicate instead of popping a conflict prompt or failing.
          if (pasteType === 'copy' && inspection.samePath) {
            resolution = 'rename'
          } else {
            const choice = await promptPasteConflictResolution({
              conflicts: inspection.conflicts,
              mergedFolder:
                inspection.srcIsDirectory &&
                inspection.destIsDirectory &&
                !inspection.samePath,
              allowOverwrite: !inspection.samePath
            })
            if (choice === 'cancel') return
            resolution = choice
          }
        }
      } else if (window.fileUtils?.pathExists) {
        const srcExists = await window.fileUtils.pathExists(src)
        if (!srcExists) {
          showSidebarToast('error', t('sideBar.paste.sourceNotFound', { name: itemName }))
          return
        }

        const destExists = await window.fileUtils.pathExists(dest)
        if (destExists) {
          const choice = await promptPasteConflictResolution({
            conflicts: [
              {
                relativePath: itemName,
                srcPath: src,
                destPath: dest,
                srcType: fallbackIsDirectory ? 'directory' : 'file',
                destType: fallbackIsDirectory ? 'directory' : 'file'
              }
            ],
            mergedFolder: false,
            allowOverwrite: !isProjectPathMatch(src, dest)
          })
          if (choice === 'cancel') return
          resolution = choice
        }
      }

      const pathMoveSnapshot =
        isMoveAction ? editorStore.SNAPSHOT_PATH_MOVE_STATE(src) : undefined

      const result = await pasteWithMerge({ type: pasteType, src, dest, resolution })

      const transferredCount = result.movedItems.length + result.copiedItems.length
      if (result.skippedCount > 0 && transferredCount === 0) {
        if (clearClipboardOnSuccess) {
          clipboard.value = null
        }
        showSidebarToast('info', t('sideBar.paste.skippedAll', { name: itemName }))
        return
      }

      if (isMoveAction) {
        for (const item of result.movedItems) {
          syncMovedPathState({
            src: item.src,
            dest: item.dest,
            isFileNode: !item.isDirectory,
            pathMoveSnapshot,
            syncClipboard: !clearClipboardOnSuccess
          })
        }
        if (result.merged && projectTree.value) {
          if (result.removedSrc) {
            takeFolderNode(projectTree.value, src)
          }
          const destFolder = findExactFolderNodeByPath(projectTree.value, dest)
          if (destFolder && destFolder !== projectTree.value && destFolder.isCollapsed) {
            destFolder.isCollapsed = false
          }
          resortTree(
            projectTree.value,
            String(preferencesStore.fileSortBy),
            String(preferencesStore.fileSortOrder)
          )
        }
      } else if (projectTree.value) {
        for (const item of result.copiedItems) {
          placeCopiedNodeInTree(projectTree.value, item.src, item.dest, item.isDirectory)
        }
        if (result.merged) {
          const destFolder = findExactFolderNodeByPath(projectTree.value, dest)
          if (destFolder && destFolder !== projectTree.value && destFolder.isCollapsed) {
            destFolder.isCollapsed = false
          }
        }
        resortTree(
          projectTree.value,
          String(preferencesStore.fileSortBy),
          String(preferencesStore.fileSortOrder)
        )
      }

      if (clearClipboardOnSuccess) {
        clipboard.value = null
      }
      const successKey = result.merged
        ? result.skippedCount > 0
          ? 'sideBar.paste.mergeWithSkippedSuccess'
          : 'sideBar.paste.mergeSuccess'
        : isMoveAction
          ? 'sideBar.paste.moveSuccess'
          : 'sideBar.paste.copySuccess'
      showSidebarToast(
        'success',
        t(successKey, { name: itemName, skipped: result.skippedCount })
      )
    } catch (err) {
      showSidebarToast('error', formatPasteError(err))
    }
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
      const { pathname: src, isDirectory } = activeItem.value || {}
      if (!src) return
      clipboard.value = { type: String(type), src, isDirectory: Boolean(isDirectory) }
    })
    bus.on('SIDEBAR::paste', async () => {
      const cb = clipboard.value
      const { pathname, isDirectory } = activeItem.value || {}
      let dirname = ''
      if (pathname) {
        dirname = isDirectory ? pathname : window.path.dirname(pathname)
      } else if (projectTree.value?.pathname) {
        dirname = projectTree.value.pathname
      }
      if (!cb || !cb.src || !dirname) return

      const pasteType: PasteType = cb.type === 'cut' ? 'cut' : 'copy'
      await executeSidebarTransfer({
        type: pasteType,
        src: cb.src,
        targetDir: dirname,
        fallbackIsDirectory: Boolean(cb.isDirectory),
        clearClipboardOnSuccess: true
      })
    })
    bus.on('SIDEBAR::move-to', async () => {
      const { pathname: src, isDirectory } = activeItem.value || {}
      if (!src || !projectTree.value) return

      if (isProjectPathMatch(src, projectTree.value.pathname)) {
        showSidebarToast('warning', t('sideBar.moveTo.cannotMoveRoot'))
        return
      }

      const targets = collectMovableTargetDirectories(projectTree.value, src)
      if (!targets.some((item) => !item.disabled)) {
        showSidebarToast('info', t('sideBar.moveTo.noAvailableFolders'))
        return
      }

      const itemName = window.path.basename(src) || src
      const selectedTargetDir = await promptMoveTargetDirectory({ itemName, targets })
      if (!selectedTargetDir) return

      await executeSidebarTransfer({
        type: 'cut',
        src,
        targetDir: selectedTargetDir,
        fallbackIsDirectory: Boolean(isDirectory),
        clearClipboardOnSuccess: false
      })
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
    const dest = joinProjectPath(dirname, nextName)
    if (isProjectPathMatch(src, dest)) {
      renameCache.value = null
      return
    }
    const isRootRename = projectTree.value?.pathname
      ? isProjectPathMatch(projectTree.value.pathname, src)
      : false
    const matchedNode = findTreeNodeByPath(projectTree.value, src)
    const isFileNode = matchedNode ? matchedNode.isFile : !!activeItem.value?.isFile
    rename(src, dest)
      .then(() => {
        syncMovedPathState({
          src,
          dest,
          isFileNode,
          syncClipboard: true
        })
        renameCache.value = null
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
    revealRequest,
    OPEN_PROJECT,
    CREATE_BUFFERED_STATE,
    RESTORE_BUFFERED_STATE,
    LISTEN_FOR_LOAD_PROJECT,
    LISTEN_FOR_UPDATE_PROJECT,
    CHANGE_ACTIVE_ITEM,
    SELECT_FOLDER_BY_PATH,
    SELECT_PARENT_FOLDER_FOR_FILE,
    REVEAL_FILE_IN_TREE,
    CHANGE_CLIPBOARD,
    ASK_FOR_OPEN_PROJECT,
    LISTEN_FOR_SIDEBAR_CONTEXT_MENU,
    CREATE_FILE_DIRECTORY,
    RENAME_IN_SIDEBAR,
    OPEN_SETTING_WINDOW
  }
})
