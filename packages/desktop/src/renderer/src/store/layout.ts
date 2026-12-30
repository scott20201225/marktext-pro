import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import bus from '../bus'
import { debouncedSendBufferedState } from './bufferedState'

interface LayoutPartial {
  rightColumn?: string
  sideBarWidth?: number | string
  showDocumentToc?: boolean
}

interface SetLayoutOptions {
  scheduleBufferUpdate?: boolean
}

const normalizeSideBarWidth = (width: unknown): number => {
  const numericWidth = Number(width)
  return Number.isFinite(numericWidth) ? Math.max(numericWidth, 310) : 310
}

interface BufferedLayout {
  rightColumn: string | undefined
  sideBarWidth: number
  showDocumentToc: boolean
}

const createBufferedLayoutState = (state: unknown): BufferedLayout | null => {
  if (!state || typeof state !== 'object') return null
  const s = state as LayoutPartial

  // Pass through `rightColumn` (may be undefined). The pre-migration JS did
  // not coerce to 'files' here — RESTORE_BUFFERED_STATE then routes through
  // SET_LAYOUT which only assigns when the key is defined.
  return {
    rightColumn: s.rightColumn === 'toc' ? 'files' : s.rightColumn,
    sideBarWidth: normalizeSideBarWidth(s.sideBarWidth),
    showDocumentToc: s.showDocumentToc === true
  }
}

const initialWidth = localStorage.getItem('side-bar-width')
const initialSideBarWidth = normalizeSideBarWidth(initialWidth)
const initialDocumentTocVisible = localStorage.getItem('document-toc-visible') === 'true'
const GIT_DRAWER_HEIGHT_KEY = 'git-drawer-height-v3'
const getDefaultGitDrawerHeight = (): number => {
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 960
  return Math.min(540, Math.max(440, Math.round(viewportHeight * 0.48)))
}
const normalizeGitDrawerHeight = (h: unknown): number => {
  if (h === null || h === undefined || h === '') {
    return getDefaultGitDrawerHeight()
  }
  const num = Number(h)
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 1000
  const maxAllowed = Math.max(640, Math.round(viewportHeight * 0.78))
  return Number.isFinite(num) && num > 0
    ? Math.min(maxAllowed, Math.max(280, Math.round(num)))
    : getDefaultGitDrawerHeight()
}
const initialGitDrawerHeight = normalizeGitDrawerHeight(localStorage.getItem(GIT_DRAWER_HEIGHT_KEY))

export const useLayoutStore = defineStore('layout', () => {
  const rightColumn = ref<string>('files')
  const lastActiveRightColumn = ref<string>('files')
  const showSideBar = ref(true)
  const sideBarWidth = ref<number>(initialSideBarWidth)
  const showDocumentToc = ref<boolean>(initialDocumentTocVisible)
  const showGitDrawer = ref<boolean>(false)
  const gitDrawerHeight = ref<number>(initialGitDrawerHeight)

  // Actual rendered sidebar width. `sideBarWidth` is the right-column width
  // (clamped to ≥220 by `normalizeSideBarWidth`); when `rightColumn` is empty
  // the sidebar collapses to its 45px icon strip. Consumers that need to
  // subtract the sidebar from viewport space must use this, not the raw ref.
  const effectiveSideBarWidth = computed<number>(() => {
    if (!rightColumn.value) return 45
    return Number(sideBarWidth.value)
  })

  function SET_LAYOUT(
    layout: LayoutPartial,
    { scheduleBufferUpdate = true }: SetLayoutOptions = {}
  ): void {
    // Match the pre-migration `Object.assign(this, layout)` semantics: assign
    // each known field as-is (no normalization here; SET_SIDE_BAR_WIDTH owns
    // sideBarWidth's normalization), and skip unknown keys silently.
    if (layout.rightColumn !== undefined) {
      const nextRightColumn = layout.rightColumn === 'toc' ? 'files' : layout.rightColumn
      if (nextRightColumn) {
        lastActiveRightColumn.value = nextRightColumn
      }
      rightColumn.value = nextRightColumn
    }
    if (layout.sideBarWidth !== undefined) sideBarWidth.value = layout.sideBarWidth as number
    if (layout.showDocumentToc !== undefined) showDocumentToc.value = layout.showDocumentToc
    if (scheduleBufferUpdate) {
      debouncedSendBufferedState()
    }
  }

  function CREATE_BUFFERED_STATE(): BufferedLayout | null {
    return createBufferedLayoutState({
      rightColumn: rightColumn.value,
      sideBarWidth: sideBarWidth.value,
      showDocumentToc: showDocumentToc.value
    })
  }

  function RESTORE_BUFFERED_STATE(state: unknown): void {
    const layout = createBufferedLayoutState(state)
    if (!layout) return

    SET_SIDE_BAR_WIDTH(layout.sideBarWidth, { scheduleBufferUpdate: false })
    SET_LAYOUT(
      {
        rightColumn: layout.rightColumn,
        showDocumentToc: layout.showDocumentToc
      },
      { scheduleBufferUpdate: false }
    )
    DISPATCH_LAYOUT_MENU_ITEMS()
  }

  function TOGGLE_LAYOUT_ENTRY(entryName: string): void {
    if (entryName === 'toc') TOGGLE_DOCUMENT_TOC()
    else if (entryName === 'sideBar') TOGGLE_SIDE_BAR()
  }

  function TOGGLE_SIDE_BAR(): void {
    if (rightColumn.value) {
      lastActiveRightColumn.value = rightColumn.value
      SET_LAYOUT({ rightColumn: '' })
    } else {
      SET_LAYOUT({ rightColumn: lastActiveRightColumn.value || 'files' })
    }
  }

  function SET_SIDE_BAR_WIDTH(
    width: number | string,
    { scheduleBufferUpdate = true }: SetLayoutOptions = {}
  ): void {
    const normalizedWidth = normalizeSideBarWidth(width)
    localStorage.setItem('side-bar-width', String(normalizedWidth))
    sideBarWidth.value = normalizedWidth
    if (scheduleBufferUpdate) {
      debouncedSendBufferedState()
    }
  }

  function LISTEN_FOR_LAYOUT(): void {
    window.electron.ipcRenderer.on('mt::set-view-layout', (_e, layout) => {
      const l = layout as unknown as LayoutPartial
      if (l.rightColumn) {
        SET_LAYOUT({
          ...l,
          rightColumn: l.rightColumn === rightColumn.value ? '' : l.rightColumn
        })
      } else {
        SET_LAYOUT(l)
      }
      DISPATCH_LAYOUT_MENU_ITEMS()
    })

    window.electron.ipcRenderer.on('mt::toggle-view-layout-entry', (_e, entryName) => {
      TOGGLE_LAYOUT_ENTRY(String(entryName))
      DISPATCH_LAYOUT_MENU_ITEMS()
    })

    bus.on('view:toggle-layout-entry', (entryName: unknown) => {
      const name = String(entryName)
      TOGGLE_LAYOUT_ENTRY(name)
    })
  }

  function DISPATCH_LAYOUT_MENU_ITEMS(): void {
    // Sidebar visibility is no longer user-configurable.
  }

  function CHANGE_SIDE_BAR_WIDTH(width: number | string): void {
    SET_SIDE_BAR_WIDTH(width)
  }

  function TOGGLE_DOCUMENT_TOC(): void {
    showDocumentToc.value = !showDocumentToc.value
    localStorage.setItem('document-toc-visible', String(showDocumentToc.value))
    debouncedSendBufferedState()
  }

  function TOGGLE_GIT_DRAWER(force?: boolean): void {
    showGitDrawer.value = typeof force === 'boolean' ? force : !showGitDrawer.value
  }

  function SET_GIT_DRAWER_HEIGHT(height: number, persist = true): void {
    const clamped = normalizeGitDrawerHeight(height)
    gitDrawerHeight.value = clamped
    if (persist) {
      localStorage.setItem(GIT_DRAWER_HEIGHT_KEY, String(clamped))
    }
  }

  return {
    rightColumn,
    showSideBar,
    sideBarWidth,
    showDocumentToc,
    showGitDrawer,
    gitDrawerHeight,
    effectiveSideBarWidth,
    SET_LAYOUT,
    CREATE_BUFFERED_STATE,
    RESTORE_BUFFERED_STATE,
    TOGGLE_LAYOUT_ENTRY,
    SET_SIDE_BAR_WIDTH,
    LISTEN_FOR_LAYOUT,
    DISPATCH_LAYOUT_MENU_ITEMS,
    CHANGE_SIDE_BAR_WIDTH,
    TOGGLE_DOCUMENT_TOC,
    TOGGLE_SIDE_BAR,
    TOGGLE_GIT_DRAWER,
    SET_GIT_DRAWER_HEIGHT
  }
})
