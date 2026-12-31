<template>
  <div
    ref="fileEl"
    :title="file.pathname"
    :data-pathname="file.pathname"
    class="side-bar-file"
    :style="{
      'padding-left': `${depth * 6 + 10}px`,
      opacity: isSupportedFile ? 1 : 0.75
    }"
    :class="[
      { current: currentFile?.pathname === file.pathname, active: isFileActive }
    ]"
    :draggable="renameCache !== file.pathname"
    @click.stop="handleFileClick"
    @dragstart="handleDragStart"
    @dragend="handleDragEnd"
  >
    <file-icon :name="file.name" />
    <input
      v-if="renameCache === file.pathname"
      ref="renameInput"
      v-model="newName"
      type="text"
      class="rename"
      @click.stop="noop"
      @mousedown.stop
      @dragstart.stop.prevent
      @keydown.enter.prevent="renameFromKeyboard"
      @blur="renameOnBlur"
    >
    <span v-else class="file-name">{{ file.name }}</span>
    <button
      class="file-action-button"
      type="button"
      :title="t('sideBar.tree.nodeActions')"
      @click.stop="showFileActionMenu"
    >
      <el-icon :size="14">
        <MoreFilled />
      </el-icon>
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, nextTick, computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useProjectStore } from '@/store/project'
import { useEditorStore } from '@/store/editor'
import { useMarkShareStore } from '@/store/markShare'
import { MoreFilled } from '@element-plus/icons-vue'
import FileIcon from './icon.vue'
import { showContextMenu } from '../../contextMenu/sideBar'
import bus from '../../bus'
import type { TreeFileNode } from './types'
import { useI18n } from 'vue-i18n'
import { getDrawioConfiguration } from '@/util/drawioConfiguration'
import { getMindMapConfiguration } from '@/util/mindmapConfiguration'
import { getPdfConfiguration } from '@/util/pdfConfiguration'
import { handleKdbxeFileClick } from '../../util/kdbxeClick'

const props = defineProps<{
  file: TreeFileNode
  depth: number
}>()

const projectStore = useProjectStore()
const editorStore = useEditorStore()
const markShareStore = useMarkShareStore()
const { t } = useI18n()

const handleDragStart = (event: DragEvent): void => {
  const target = event.target as HTMLElement | null
  if (
    renameCache.value === props.file.pathname ||
    target?.closest('input, textarea, select, [contenteditable="true"]')
  ) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  if (!props.file?.pathname || !event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'copy'
  event.dataTransfer.setData(
    'application/x-markshare-paths',
    JSON.stringify([props.file.pathname])
  )
  markShareStore.showDragRadar([props.file.pathname], false)
}

const handleDragEnd = (): void => {
  markShareStore.scheduleHideDragRadar(150)
}

const newName = ref('')
const fileEl = ref<HTMLDivElement | null>(null)
const renameInput = ref<HTMLInputElement | null>(null)

const { renameCache } = storeToRefs(projectStore)
const { activeItem } = storeToRefs(projectStore)
const { clipboard } = storeToRefs(projectStore)
const { currentFile, tabs } = storeToRefs(editorStore)
let skipNextBlur = false

const isFileActive = computed<boolean>(() => {
  const active = activeItem.value
  if (!active || !active.pathname) return false
  if (active.id && props.file.id && active.id === props.file.id) return true
  return window.fileUtils?.isSamePathSync
    ? window.fileUtils.isSamePathSync(active.pathname, props.file.pathname)
    : active.pathname === props.file.pathname
})

const isSupportedFile = computed<boolean>(() => {
  const f = props.file
  if (f.isMarkdown || f.isDrawing || f.isMindMap || f.isKdbx || f.isKdbxe || /\.kdbxe$/i.test(f.pathname) || f.isCodeFile || f.isPdf || /\.pdf$/i.test(f.pathname)) {
    return true
  }
  return window.fileUtils?.isCodeOrTextFilePath ? window.fileUtils.isCodeOrTextFilePath(f.pathname) : false
})

// from fileMixins
const handleFileClick = (): void => {
  const { isMarkdown, isDrawing, isMindMap, isKdbx, isKdbxe, isCodeFile, isPdf, pathname } = props.file
  projectStore.SELECT_PARENT_FOLDER_FOR_FILE(pathname)
  if (isPdf || /\.pdf$/i.test(pathname)) {
    void window.electron.ipcRenderer.invoke(
      'mt::pdf::open',
      pathname,
      getPdfConfiguration()
    )
    return
  }
  if (isDrawing || /\.drawio$/i.test(pathname)) {
    void window.electron.ipcRenderer.invoke(
      'mt::drawio::open',
      pathname,
      getDrawioConfiguration()
    )
    return
  }
  if (isMindMap || /\.smm$/i.test(pathname)) {
    void window.electron.ipcRenderer.invoke(
      'mt::mindmap::open',
      pathname,
      getMindMapConfiguration()
    )
    return
  }
  if (isKdbxe || /\.kdbxe$/i.test(pathname)) {
    void handleKdbxeFileClick(pathname)
    return
  }
  if (isKdbx || /\.kdbx$/i.test(pathname)) {
    void window.electron.ipcRenderer.invoke('mt::kdbx::open', pathname)
    return
  }
  const isCodeOrText = isCodeFile || (window.fileUtils?.isCodeOrTextFilePath ? window.fileUtils.isCodeOrTextFilePath(pathname) : false)
  if (!isMarkdown && !isCodeOrText) return
  const openedTab = tabs.value.find((f) => window.fileUtils.isSamePathSync(f.pathname, pathname))
  if (openedTab) {
    if (currentFile.value?.pathname === openedTab.pathname) {
      return
    }
    editorStore.UPDATE_CURRENT_FILE(openedTab)
  } else {
    window.electron.ipcRenderer.send('mt::open-file', pathname, {})
  }
}

const noop = (): void => {}

const focusRenameInput = (): void => {
  nextTick(() => {
    if (renameInput.value) {
      renameInput.value.focus()
      newName.value = props.file.name
    }
  })
}

const rename = (): void => {
  if (newName.value) {
    projectStore.RENAME_IN_SIDEBAR(newName.value)
  }
}

const renameFromKeyboard = (): void => {
  skipNextBlur = true
  rename()
  window.setTimeout(() => { skipNextBlur = false }, 0)
}

const renameOnBlur = (): void => {
  if (!skipNextBlur) rename()
}

const showFileActionMenu = (event: MouseEvent): void => {
  projectStore.CHANGE_ACTIVE_ITEM(props.file)
  const target = event.currentTarget as HTMLElement | null
  const rect = target?.getBoundingClientRect()
  showContextMenu(
    {
      clientX: rect ? rect.left + rect.width / 2 : event.clientX,
      clientY: rect ? rect.bottom : event.clientY
    },
    !!clipboard.value
  )
}

onMounted(() => {
  if (fileEl.value) {
    fileEl.value.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      projectStore.CHANGE_ACTIVE_ITEM(props.file)
      showContextMenu(event, !!clipboard.value)
    })
  }

  bus.on('SIDEBAR::show-rename-input', focusRenameInput)
})
</script>

<style scoped>
.side-bar-file {
  display: flex;
  position: relative;
  align-items: center;
  cursor: default;
  user-select: none;
  height: 30px;
  margin: 1px 6px;
  box-sizing: border-box;
  padding-right: 6px;
  border-radius: 7px;
  gap: 6px;
  color: var(--tree-text-color, var(--sideBarTitleColor));
  transition: background-color 0.14s ease, color 0.14s ease;
  &:hover {
    background: color-mix(in srgb, var(--editorColor) 5.5%, transparent);
  }
  & > .file-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--tree-text-color, var(--sideBarTitleColor));
  }
}
.side-bar-file.current {
  background: color-mix(in srgb, var(--themeColor) 13%, transparent);
  font-weight: 500;
}
.side-bar-file.current::before {
  content: '';
  position: absolute;
  left: 3px;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 14px;
  border-radius: 999px;
  background: var(--themeColor);
}
.side-bar-file.active:not(.current) {
  background: color-mix(in srgb, var(--editorColor) 6%, transparent);
}
.side-bar-file.active > .file-name {
  color: var(--tree-text-color, var(--sideBarTitleColor));
}
.side-bar-file.current > .file-name {
  color: var(--themeColor);
}
.side-bar-file.is-located {
  animation: side-bar-file-locate-pulse 1.2s ease-out;
}
@keyframes side-bar-file-locate-pulse {
  0% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--themeColor) 55%, transparent);
    background: color-mix(in srgb, var(--themeColor) 26%, transparent);
  }
  70% {
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--themeColor) 0%, transparent);
    background: color-mix(in srgb, var(--themeColor) 18%, transparent);
  }
  100% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--themeColor) 0%, transparent);
  }
}
.side-bar-file > input.rename {
  flex: 1;
  min-width: 0;
}
.file-action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--tree-icon-color, var(--sideBarIconColor));
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}
.side-bar-file:hover .file-action-button,
.side-bar-file.current .file-action-button,
.file-action-button:focus-visible {
  opacity: 1;
}
.file-action-button:hover {
  background: color-mix(in srgb, var(--editorColor) 8%, transparent);
  color: var(--tree-text-color, var(--sideBarTitleColor));
}
input.rename {
  height: 22px;
  outline: none;
  margin: 5px 0;
  padding: 0 8px;
  color: var(--tree-text-color, var(--sideBarTitleColor));
  border: 1px solid var(--floatBorderColor);
  background: var(--floatBorderColor);
  width: 100%;
  border-radius: 3px;
}
</style>
