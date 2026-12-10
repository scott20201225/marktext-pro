<template>
  <div
    class="opened-file"
    :title="file.pathname"
    :class="[{ active: currentFile?.id === file.id, unsaved: !file.isSaved }]"
    @click="selectFile(file)"
  >
    <el-icon
      class="close-icon"
      :size="10"
      @click.stop="removeFileInTab(file)"
    >
      <Close />
    </el-icon>
    <span class="name">{{ file.filename }}</span>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useEditorStore } from '@/store/editor'
import { Close } from '@element-plus/icons-vue'
import type { TabDescriptor } from './types'

defineProps<{
  file: TabDescriptor
}>()

const editorStore = useEditorStore()

const { currentFile } = storeToRefs(editorStore)

const selectFile = (file: TabDescriptor): void => {
  if (file.id !== currentFile.value?.id) {
    editorStore.UPDATE_CURRENT_FILE(file)
  }
}

const removeFileInTab = (file: TabDescriptor): void => {
  const { isSaved } = file
  if (isSaved) {
    editorStore.FORCE_CLOSE_TAB(file)
  } else {
    editorStore.CLOSE_UNSAVED_TAB(file)
  }
}
</script>

<style scoped>
.opened-file {
  display: flex;
  align-items: center;
  user-select: none;
  height: 28px;
  line-height: 28px;
  margin: 1px 6px;
  padding: 0 10px 0 30px;
  border-radius: 7px;
  position: relative;
  color: var(--tree-text-color, var(--sideBarTitleColor));
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
  & > .close-icon {
    display: none;
    position: absolute;
    top: 9px;
    left: 10px;
    cursor: pointer;
    color: var(--tree-icon-color, var(--sideBarIconColor));
  }
  & > .close-icon:hover {
    color: var(--tree-text-color, var(--sideBarTitleColor));
  }
  &:hover > .close-icon {
    display: inline-flex;
  }
  &:hover {
    background: color-mix(in srgb, var(--editorColor) 5.5%, transparent);
    color: var(--tree-text-color, var(--sideBarTitleColor));
  }
  & > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: inherit;
  }
}
.opened-file.active {
  background: color-mix(in srgb, var(--themeColor) 13%, transparent);
  color: var(--themeColor);
  font-weight: 500;
}
.unsaved.opened-file::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #e6a23c;
  position: absolute;
  top: 11px;
  left: 12px;
}
.unsaved.opened-file:hover::before {
  content: none;
}
</style>
