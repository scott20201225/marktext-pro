import {
  SEPARATOR,
  getNewFile,
  getNewDrawing,
  getNewKdbx,
  getNewMindMapMenu,
  getNewDirectory,
  getCOPY,
  getCopyPath,
  getPASTE,
  getMoveTo,
  getRENAME,
  getDELETE,
  getShowInFolder,
  getShareLan,
  getMarkShare
} from './menuItems'
import { popupContextMenu, type ContextMenuItem } from '../popupMenu'

export const showContextMenu = (
  event: { clientX: number; clientY: number },
  hasPathCache: boolean,
  canMoveTo: boolean = true
): void => {
  const contextItems: ContextMenuItem[] = [
    getNewFile(),
    getNewMindMapMenu(),
    getNewDrawing(),
    getNewKdbx(),
    getNewDirectory(),
    SEPARATOR,
    getCOPY(),
    getPASTE(),
    getMoveTo(),
    SEPARATOR,
    getRENAME(),
    getDELETE(),
    SEPARATOR,
    getCopyPath(),
    SEPARATOR,
    getShowInFolder(),
    SEPARATOR,
    getShareLan(),
    getMarkShare()
  ]

  for (const item of contextItems) {
    if (item?.id === 'pasteMenuItem') {
      item.enabled = hasPathCache
    } else if (item?.id === 'moveToMenuItem') {
      item.enabled = canMoveTo
    }
  }

  const items: ContextMenuItem[] = contextItems.map((item) => {
    if (!item || item.type === 'separator') return item
    const click = item.click
    return {
      ...item,
      click: click ? () => click(null, null) : undefined
    }
  })

  popupContextMenu(items, { x: event.clientX, y: event.clientY })
}
