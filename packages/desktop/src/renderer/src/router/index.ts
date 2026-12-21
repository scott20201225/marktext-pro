import type { RouteRecordRaw } from 'vue-router'
// `App` MUST stay statically imported so `App.vue` mounts and registers
// `mt::bootstrap-editor` / `mt::load-state` IPC listeners synchronously before
// BrowserWindow's `did-finish-load` fires.
import App from '@/pages/app.vue'

// Lazy-load secondary window routes and preference sub-pages so they are not
// loaded until that window/route is opened.
const Preference = () => import('@/pages/preference.vue')
const ClipboardModal = () => import('@/pages/clipboardModal.vue')
const ScreenCapture = () => import('@/pages/screenCapture.vue')
const PinWindow = () => import('@/pages/pinWindow.vue')
const PinToolbar = () => import('@/pages/pinToolbar.vue')
const General = () => import('@/prefComponents/general/index.vue')
const Editor = () => import('@/prefComponents/editor/index.vue')
const Markdown = () => import('@/prefComponents/markdown/index.vue')
const SpellChecker = () => import('@/prefComponents/spellchecker/index.vue')
const Theme = () => import('@/prefComponents/theme/index.vue')
const Keybindings = () => import('@/prefComponents/keybindings/index.vue')
const Terminal = () => import('@/prefComponents/terminal/index.vue')

const parseSettingsPage = (type: string | null | undefined): string => {
  let pageUrl = '/preference'
  if (type && /\/spelling$/.test(type)) {
    pageUrl += '/spelling'
  }
  return pageUrl
}

const parseInitialRoute = (type: string | null | undefined): string => {
  if (type === 'editor') return '/editor'
  if (type === 'clipboard') return '/clipboard'
  if (type === 'capture') return '/capture'
  if (type === 'pin') return '/pin'
  if (type === 'pin-toolbar') return '/pin-toolbar'
  return parseSettingsPage(type)
}

const routes = (type: string | null | undefined): RouteRecordRaw[] => [
  {
    path: '/',
    redirect: parseInitialRoute(type)
  },
  {
    path: '/editor',
    component: App
  },
  {
    path: '/clipboard',
    component: ClipboardModal
  },
  {
    path: '/capture',
    component: ScreenCapture
  },
  {
    path: '/pin',
    component: PinWindow
  },
  {
    path: '/pin-toolbar',
    component: PinToolbar
  },
  {
    path: '/preference',
    component: Preference,
    children: [
      {
        path: '',
        component: General
      },
      {
        path: 'general',
        component: General,
        name: 'general'
      },
      {
        path: 'editor',
        component: Editor,
        name: 'editor'
      },
      {
        path: 'markdown',
        component: Markdown,
        name: 'markdown'
      },
      {
        path: 'spelling',
        component: SpellChecker,
        name: 'spelling'
      },
      {
        path: 'theme',
        component: Theme,
        name: 'theme'
      },
      {
        path: 'keybindings',
        component: Keybindings,
        name: 'keybindings'
      },
      {
        path: 'terminal',
        component: Terminal,
        name: 'terminal'
      }
    ]
  }
]

export default routes
