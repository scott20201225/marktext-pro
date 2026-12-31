<template>
  <div class="tree-view">
    <div class="title">
      <!-- Placeholder -->
    </div>

    <!-- Opened tabs -->
    <div v-if="openedFilesInSidebar" class="opened-files">
      <div class="title">
        <el-icon
          class="icon-arrow"
          :class="{ fold: !showOpenedFiles }"
          :size="12"
          @click.stop="toggleOpenedFiles()"
        >
          <ArrowRight />
        </el-icon>
        <span
          class="default-cursor text-overflow"
          @dblclick.stop="toggleOpenedFiles()"
        >{{
          t('sideBar.tree.openedFiles')
        }}</span>
        <a
          href="javascript:;"
          :title="t('sideBar.tree.saveAll')"
          @click.stop="saveAll(false)"
        >
          <svg
            class="icon"
            aria-hidden="true"
          >
            <use xlink:href="#icon-save-all" />
          </svg>
        </a>
        <a
          href="javascript:;"
          :title="t('sideBar.tree.closeAll')"
          @click.stop="saveAll(true)"
        >
          <svg
            class="icon"
            aria-hidden="true"
          >
            <use xlink:href="#icon-close-all" />
          </svg>
        </a>
      </div>
      <div
        v-show="showOpenedFiles"
        class="opened-files-list"
      >
        <transition-group name="list">
          <opened-file
            v-for="tab of tabs"
            :key="tab.id"
            :file="tab"
          />
        </transition-group>
      </div>
    </div>

    <!-- Project tree view -->
    <div
      v-if="projectTree"
      class="project-tree"
    >
      <div
        class="title"
        :class="{ active: isRootActive }"
        @click.stop="handleRootClick"
        @contextmenu.prevent="handleRootContextMenu"
      >
        <el-icon
          class="icon-arrow"
          :class="{ fold: !showDirectories }"
          :size="12"
          @click.stop="toggleDirectories()"
        >
          <ArrowRight />
        </el-icon>
        <span
          v-if="renameCache !== projectTree.pathname"
          class="default-cursor text-overflow"
          @dblclick.stop="toggleRootFromDoubleClick"
        >{{
          projectTree.name
        }}</span>
        <input
          v-else
          ref="renameInput"
          v-model="newName"
          type="text"
          class="rename"
          @click.stop="noop"
                @keydown.enter.prevent="renameRootFromKeyboard"
                @blur="renameRootOnBlur"
        >
        <span
          v-if="isWorkspaceScanning"
          class="workspace-scan-dot"
          aria-hidden="true"
        />
        <button
          class="tree-action-button"
          type="button"
          :title="t('sideBar.tree.workspaceActions')"
          @click.stop="showRootActionMenu"
        >
          <el-icon :size="14">
            <MoreFilled />
          </el-icon>
        </button>
      </div>
      <div
        v-show="showDirectories"
        class="tree-wrapper"
        @click="handleTreeWrapperClick"
        @contextmenu.prevent.stop="handleTreeWrapperContextMenu"
      >
        <folder
          v-for="folder of projectTree.folders"
          :key="folder.id"
          :folder="folder"
          :depth="depth"
        />
        <input
          v-show="createCacheDirname === projectTree.pathname"
          ref="input"
          v-model="createName"
          :placeholder="createInputPlaceholder"
          type="text"
          class="new-input"
          :style="{ 'margin-left': `${depth * 5 + 15}px` }"
          @keydown.enter.prevent="handleInputEnterFromKeyboard"
          @blur="handleInputBlur"
        >
        <file
          v-for="file of projectTree.files"
          :key="file.id"
          :file="file"
          :depth="depth"
        />
        <div
          v-if="
            projectTree.files.length === 0 &&
              projectTree.folders.length === 0 &&
              createCacheDirname !== projectTree.pathname
          "
          class="empty-project"
        >
          <span>{{ t('sideBar.tree.emptyProject') }}</span>
          <div class="centered-group">
            <button
              class="button-primary"
              @click.stop="createFile"
            >
              {{ t('sideBar.tree.createFile') }}
            </button>
          </div>
        </div>
      </div>
    </div>
    <div
      v-else
      class="open-project"
    >
      <div class="centered-group">
        <el-button
          text
          bg
          type="primary"
          @click="openFolder"
        >
          {{ t('sideBar.tree.openFolder') }}
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useProjectStore } from '@/store/project'
import { useEditorStore } from '@/store/editor'
import { usePreferencesStore } from '@/store/preferences'
import Folder from './treeFolder.vue'
import File from './treeFile.vue'
import OpenedFile from './treeOpenedTab.vue'
import bus from '../../bus'
import { showContextMenu } from '../../contextMenu/sideBar'
import { useI18n } from 'vue-i18n'
import { ArrowRight, MoreFilled } from '@element-plus/icons-vue'
import type { TreeNode, TabDescriptor } from './types'

const { t } = useI18n()

const props = defineProps<{
  // The project store seeds `projectTree` as `null` until a folder is
  // opened; the template renders the "open project" empty-state behind
  // `v-if="projectTree"`. Type the prop nullable to match runtime + the
  // template guard.
  projectTree: TreeNode | null
  openedFiles?: TabDescriptor[]
  tabs?: TabDescriptor[]
}>()

const depth = 0
// Persist the section collapse state (#2421). The tree is rendered under a
// v-if and is destroyed when the sidebar collapses to its icon strip, so local
// refs reset to expanded on re-open. Back them with localStorage (like the
// sidebar width) so the state survives a re-mount and app restart.
const SHOW_DIRECTORIES_KEY = 'side-bar-show-directories'
const SHOW_OPENED_FILES_KEY = 'side-bar-show-opened-files'
const readSectionExpanded = (key: string): boolean => localStorage.getItem(key) !== 'false'
const showDirectories = ref(readSectionExpanded(SHOW_DIRECTORIES_KEY))
const showOpenedFiles = ref(readSectionExpanded(SHOW_OPENED_FILES_KEY))
const createName = ref('')
const newName = ref('')
const input = ref<HTMLInputElement | null>(null)
const renameInput = ref<HTMLInputElement | null>(null)
let skipNextBlur = false

const projectStore = useProjectStore()
const editorStore = useEditorStore()
const preferencesStore = usePreferencesStore()

// Computed properties
const { createCache, renameCache, clipboard, activeItem, isWorkspaceScanning, revealRequest } = storeToRefs(projectStore)
const { openedFilesInSidebar } = storeToRefs(preferencesStore)

const isRootActive = computed<boolean>(() => {
  if (!props.projectTree) return false
  const active = activeItem.value
  if (!active || !active.pathname) return false
  return window.fileUtils?.isSamePathSync
    ? window.fileUtils.isSamePathSync(active.pathname, props.projectTree.pathname)
    : active.pathname === props.projectTree.pathname
})

const handleRootClick = (): void => {
  if (!props.projectTree) return
  projectStore.CHANGE_ACTIVE_ITEM(props.projectTree)
}

const handleTreeWrapperClick = (event: MouseEvent): void => {
  const target = event.target as HTMLElement | null
  if (
    target &&
    !target.closest('.side-bar-folder, .side-bar-file, .empty-project, .new-input, input.rename')
  ) {
    if (props.projectTree) {
      projectStore.CHANGE_ACTIVE_ITEM(props.projectTree)
    }
  }
}

// The createCache state is `{ dirname, type }` while an input is shown, and
// `{}` otherwise. Expose a typed accessor for the template so we don't have
// to thread `as any` through every comparison.
const createCacheDirname = computed<string | undefined>(() => {
  const cache = createCache.value as { dirname?: string }
  return cache.dirname
})

const createInputPlaceholder = computed(() => {
  const cache = createCache.value as { type?: string }
  if (cache.type === 'directory') {
    return t('sideBar.tree.enterDirectoryName')
  }
  if (cache.type === 'drawing' || cache.type === 'mindmap' || cache.type === 'kdbx') {
    return t('sideBar.tree.documentNamePlaceholder')
  }
  return t('sideBar.tree.enterMarkdownFileName')
})

// Methods
const openFolder = (): void => {
  projectStore.ASK_FOR_OPEN_PROJECT()
}

const saveAll = (isClose: boolean): void => {
  editorStore.ASK_FOR_SAVE_ALL(isClose)
}

const createFile = (): void => {
  projectStore.CHANGE_ACTIVE_ITEM(props.projectTree)
  bus.emit('SIDEBAR::new', 'file')
}

const handleRootContextMenu = (event: MouseEvent): void => {
  projectStore.CHANGE_ACTIVE_ITEM(props.projectTree)
  showContextMenu(event, !!clipboard.value, false)
}

const showRootActionMenu = (event: MouseEvent): void => {
  if (!props.projectTree) return
  projectStore.CHANGE_ACTIVE_ITEM(props.projectTree)
  const target = event.currentTarget as HTMLElement | null
  const rect = target?.getBoundingClientRect()
  showContextMenu(
    {
      clientX: rect ? rect.left + rect.width / 2 : event.clientX,
      clientY: rect ? rect.bottom : event.clientY
    },
    !!clipboard.value,
    false
  )
}

const handleTreeWrapperContextMenu = (event: MouseEvent): void => {
  const target = event.target as HTMLElement | null
  if (target?.closest('.side-bar-folder, .side-bar-file')) return
  handleRootContextMenu(event)
}

const noop = (): void => {}

const toggleOpenedFiles = (): void => {
  showOpenedFiles.value = !showOpenedFiles.value
  localStorage.setItem(SHOW_OPENED_FILES_KEY, String(showOpenedFiles.value))
}

const toggleDirectories = (): void => {
  showDirectories.value = !showDirectories.value
  localStorage.setItem(SHOW_DIRECTORIES_KEY, String(showDirectories.value))
}

const toggleRootFromDoubleClick = (): void => {
  toggleDirectories()
}

// From createFileOrDirectoryMixins
const handleInputFocus = (): void => {
  nextTick(() => {
    if (input.value) {
      input.value.focus()
      createName.value = ''
    }
  })
}

const handleInputEnter = (): void => {
  const name = createName.value
  createName.value = ''
  projectStore.CREATE_FILE_DIRECTORY(name)
}

const handleInputEnterFromKeyboard = (): void => {
  skipNextBlur = true
  handleInputEnter()
  window.setTimeout(() => { skipNextBlur = false }, 0)
}

const handleInputBlur = (): void => {
  if (!skipNextBlur) handleInputEnter()
}

const focusRenameInput = (): void => {
  if (!props.projectTree || renameCache.value !== props.projectTree.pathname) return
  nextTick(() => {
    if (renameInput.value) {
      renameInput.value.focus()
      newName.value = props.projectTree?.name ?? ''
    }
  })
}

const renameRoot = (): void => {
  if (newName.value) {
    projectStore.RENAME_IN_SIDEBAR(newName.value)
  }
}

const renameRootFromKeyboard = (): void => {
  skipNextBlur = true
  renameRoot()
  window.setTimeout(() => { skipNextBlur = false }, 0)
}

const renameRootOnBlur = (): void => {
  if (!skipNextBlur) renameRoot()
}

let locatePulseTimer: ReturnType<typeof setTimeout> | null = null
let activeLocatedEl: HTMLElement | null = null

const isSamePath = (a: string, b: string): boolean => {
  return window.fileUtils?.isSamePathSync
    ? window.fileUtils.isSamePathSync(a, b)
    : a === b
}

const clearLocatePulse = (): void => {
  if (locatePulseTimer !== null) {
    clearTimeout(locatePulseTimer)
    locatePulseTimer = null
  }
  if (activeLocatedEl) {
    activeLocatedEl.classList.remove('is-located')
    activeLocatedEl = null
  }
}

const performReveal = async (req: { pathname: string; nonce: number }): Promise<void> => {
  if (!showDirectories.value) {
    showDirectories.value = true
    localStorage.setItem(SHOW_DIRECTORIES_KEY, 'true')
  }

  let targetEl: HTMLElement | null = null
  for (let attempt = 0; attempt < 8; attempt++) {
    await nextTick()
    if (revealRequest.value?.nonce !== req.nonce) return
    const candidates = document.querySelectorAll<HTMLElement>('.tree-wrapper [data-pathname]')
    for (const el of candidates) {
      const p = el.dataset.pathname
      if (p && isSamePath(p, req.pathname)) {
        targetEl = el
        break
      }
    }
    if (targetEl) break
  }

  if (targetEl) {
    targetEl.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
    clearLocatePulse()
    // Force reflow so rapid consecutive clicks restart the highlight pulse.
    void targetEl.offsetWidth
    targetEl.classList.add('is-located')
    activeLocatedEl = targetEl
    locatePulseTimer = setTimeout(() => {
      if (activeLocatedEl === targetEl) {
        targetEl.classList.remove('is-located')
        activeLocatedEl = null
      }
      locatePulseTimer = null
    }, 1250)
  }

  if (revealRequest.value?.nonce === req.nonce) {
    projectStore.revealRequest = null
  }
}

watch(
  revealRequest,
  (req) => {
    if (req) {
      void performReveal(req)
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  clearLocatePulse()
})

onMounted(() => {
  bus.on('SIDEBAR::show-new-input', handleInputFocus)
  bus.on('SIDEBAR::show-rename-input', focusRenameInput)

  // Hide rename / create inputs on outside clicks. Buttons that open these
  // inputs must use @click.stop so their click never reaches this listener.
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null
    if (target && target.tagName !== 'INPUT') {
      if (!target.closest('.side-bar, .tree-view, .context-menu, .project-tree')) {
        projectStore.CHANGE_ACTIVE_ITEM({})
      }
      projectStore.createCache = {}
      projectStore.renameCache = null
    }
  })

  document.addEventListener('contextmenu', (event) => {
    const target = event.target as HTMLElement | null
    if (target && target.tagName !== 'INPUT') {
      projectStore.createCache = {}
      projectStore.renameCache = null
    }
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      projectStore.createCache = {}
      projectStore.renameCache = null
    }
  })
})
</script>

<style scoped>
.list-item {
  display: inline-block;
  margin-right: 10px;
}

.list-enter-active,
.list-leave-active {
  transition: all 0.2s;
}
.list-enter, .list-leave-to
  /* .list-leave-active for below version 2.1.8 */ {
  opacity: 0;
  transform: translateX(-50px);
}
:global(body) {
  --tree-text-color: color-mix(in srgb, var(--editorBgColor) 8%, #000000 92%);
  --tree-icon-color: color-mix(in srgb, var(--editorBgColor) 25%, #000000 75%);
}
:global(body.dark) {
  --tree-text-color: color-mix(in srgb, var(--editorBgColor) 5%, #ffffff 95%);
  --tree-icon-color: color-mix(in srgb, var(--editorBgColor) 20%, #ffffff 80%);
}
.tree-view {
  font-size: 14px;
  color: var(--tree-text-color);
  display: flex;
  flex-direction: column;
  height: 100%;
}
.tree-view > .title {
  height: 35px;
  line-height: 35px;
  padding: 0 15px;
  display: flex;
  flex-shrink: 0;
  flex-direction: row-reverse;
  color: var(--tree-text-color);
}

.icon-arrow {
  margin-right: 5px;
  transition: transform 0.25s ease-out;
  transform: rotate(90deg);
  color: var(--tree-icon-color);
  cursor: pointer;
}

.icon-arrow.fold {
  transform: rotate(0);
}

.opened-files > .title,
.project-tree > .title {
  height: 34px;
  line-height: 34px;
  padding: 0 8px 0 12px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--tree-text-color);
  border-bottom: none;
}

.opened-files .title {
  display: flex;
  align-items: center;
}

.opened-files .title > span {
  flex: 1;
  color: var(--tree-text-color);
}

.opened-files .title > a {
  display: none;
  text-decoration: none;
  color: var(--tree-icon-color);
  margin-left: 8px;
}
.opened-files div.title:hover > a,
.opened-files div.title > a:hover {
  display: block;
}

.opened-files div.title:hover > a:hover,
.opened-files div.title > a:hover:hover {
  color: var(--highlightThemeColor);
}
.opened-files {
  display: flex;
  flex-direction: column;
  margin-bottom: 8px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--editorColor) 10%, transparent);
  background: color-mix(in srgb, var(--editorBgColor) 28%, transparent);
  overflow: hidden;
  box-sizing: border-box;
}
.default-cursor {
  cursor: pointer;
}
.opened-files .opened-files-list {
  max-height: 112px;
  overflow: auto;
  flex: 1;
}

.opened-files .opened-files-list::-webkit-scrollbar:vertical {
  width: 8px;
}

.project-tree {
  display: flex;
  flex-direction: column;
  overflow: auto;
  flex: 1;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--editorColor) 10%, transparent);
  background: color-mix(in srgb, var(--editorBgColor) 28%, transparent);
  box-sizing: border-box;
}

.project-tree > .title {
  display: flex;
  align-items: center;
  color: var(--tree-text-color);
  cursor: default;
  user-select: none;
  transition: background-color 0.14s ease;
}

.project-tree > .title:hover {
  background: color-mix(in srgb, var(--editorColor) 4%, transparent);
}

.project-tree > .title.active {
  background: transparent;
  color: var(--themeColor);
}

.project-tree > .title.active > span {
  color: var(--themeColor);
}

.project-tree > .title > span {
  flex: 1;
  user-select: none;
  color: var(--tree-text-color);
}

.tree-action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--tree-icon-color);
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.project-tree:hover .tree-action-button,
.tree-action-button:focus-visible {
  opacity: 1;
}

.tree-action-button:hover {
  background: color-mix(in srgb, var(--editorColor) 7%, transparent);
  color: var(--tree-text-color);
}

.project-tree > .title > a {
  pointer-events: auto;
  cursor: pointer;
  margin-left: 8px;
  color: var(--tree-icon-color);
  opacity: 0;
}

.project-tree > .title > a:hover {
  color: var(--highlightThemeColor);
}

.project-tree > .title > a.active {
  color: var(--highlightThemeColor);
}

.project-tree > .tree-wrapper {
  overflow: auto;
  flex: 1;
}

.project-tree > .tree-wrapper::-webkit-scrollbar:vertical {
  width: 8px;
}
.project-tree div.title:hover > a {
  opacity: 1;
}
.open-project {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  align-items: center;
  padding-bottom: 100px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--editorColor) 10%, transparent);
  background: color-mix(in srgb, var(--editorBgColor) 28%, transparent);
  box-sizing: border-box;
}

.open-project .centered-group {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.open-project .el-button {
  margin-top: 20px;
}
.open-project .el-button.is-text.is-has-bg,
.empty-project .el-button.is-text.is-has-bg {
  background-color: var(--buttonPrimaryBgColor);
  color: var(--buttonPrimaryFontColor);
  border-color: transparent;
}
.open-project .el-button.is-text.is-has-bg:hover,
.open-project .el-button.is-text.is-has-bg:focus,
.empty-project .el-button.is-text.is-has-bg:hover,
.empty-project .el-button.is-text.is-has-bg:focus {
  background-color: var(--buttonPrimaryBgColorHover);
  color: var(--buttonPrimaryFontColorHover);
}
.new-input,
input.rename {
  outline: none;
  height: 22px;
  margin: 5px 0;
  padding: 0 6px;
  color: var(--tree-text-color);
  border: 1px solid var(--floatBorderColor);
  background: var(--inputBgColor);
  width: calc(100% - 45px);
  border-radius: 3px;
}
.tree-wrapper {
  position: relative;
}
.empty-project {
  font-size: 14px;
  display: flex;
  flex-direction: column;
  padding-top: 40px;
  align-items: center;
  color: var(--tree-text-color);
  & button {
    margin-top: 10px;
  }
}

.empty-project > a {
  color: var(--highlightThemeColor);
  text-align: center;
  margin-top: 15px;
  text-decoration: none;
}
.bold {
  font-weight: 600;
}
.workspace-scan-dot {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  margin-left: 6px;
  border-radius: 50%;
  background: var(--highlightThemeColor, #3b82f6);
  animation: workspace-scan-pulse 1s ease-in-out infinite;
}
@keyframes workspace-scan-pulse {
  0%, 100% { opacity: 0.3; transform: scale(0.85); }
  50% { opacity: 1; transform: scale(1.15); }
}
</style>
