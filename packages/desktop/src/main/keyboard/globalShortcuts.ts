import { app, globalShortcut } from 'electron'
import { exec, execFile } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import log from 'electron-log'
import { getCaptureWindowManager } from '../windows/captureWindow'
import { getClipboardModalWindow } from '../windows/clipboardModal'
import { getMacNativeHelper } from '../windows/macNativeHelper'
import { isMacTestingWindowsClipboard } from '../clipboard'
import { isOsx } from '../config'

const PID_DIR = path.join(os.homedir(), '.mark-suite', 'running')
const PID_FILE = path.join(PID_DIR, 'marktextpro.json')

const writePidFile = (): void => {
  try {
    if (!fs.existsSync(PID_DIR)) {
      fs.mkdirSync(PID_DIR, { recursive: true })
    }
    const data = {
      app: 'marktextpro',
      pid: process.pid,
      startTime: Date.now()
    }
    fs.writeFileSync(PID_FILE, JSON.stringify(data, null, 2), 'utf-8')
  } catch (err) {
    log.warn('[GlobalShortcuts] Failed to write PID file:', err)
  }
}

const removePidFile = (): void => {
  try {
    if (fs.existsSync(PID_FILE)) {
      fs.unlinkSync(PID_FILE)
    }
  } catch (err) {
    log.warn('[GlobalShortcuts] Failed to remove PID file:', err)
  }
}

let markNoteProProcessCache = false
let markNoteProCheckInFlight = false
let lastMarkNoteProCheckAt = 0
let markShotHisProcessCache = false
let markShotHisCheckInFlight = false
let lastMarkShotHisCheckAt = 0
const PROCESS_SCAN_COOLDOWN_MS = 30000

const checkHeartbeatPidFile = (filename: string): boolean => {
  try {
    const pidFile = path.join(os.homedir(), '.mark-suite', 'running', filename)
    if (fs.existsSync(pidFile)) {
      const info = JSON.parse(fs.readFileSync(pidFile, 'utf-8'))
      if (info && info.pid && info.pid !== process.pid) {
        try {
          process.kill(info.pid, 0)
          return true
        } catch {}
      }
    }
  } catch {}
  return false
}

const refreshMarkNoteProProcessCache = (force = false): void => {
  const now = Date.now()
  if (markNoteProCheckInFlight) return
  if (!force && now - lastMarkNoteProCheckAt < PROCESS_SCAN_COOLDOWN_MS) return
  if (checkHeartbeatPidFile('marknotepro.json')) {
    markNoteProProcessCache = true
    lastMarkNoteProCheckAt = now
    return
  }
  markNoteProCheckInFlight = true
  lastMarkNoteProCheckAt = now
  const done = (running: boolean): void => {
    markNoteProProcessCache = running
    markNoteProCheckInFlight = false
  }
  if (process.platform === 'win32') {
    execFile(
      'tasklist.exe',
      ['/FI', 'IMAGENAME eq marknotepro.exe', '/NH'],
      { encoding: 'utf-8', timeout: 1000, windowsHide: true },
      (err, stdout) => {
        done(!err && !!stdout && /marknotepro\.exe/i.test(stdout))
      }
    )
  } else if (process.platform === 'darwin') {
    exec(
      'pgrep -x MarkNotePro || pgrep -f "MarkNotePro.app/Contents/MacOS" || pgrep -f "MarkNotePro/packages/desktop/out/main"',
      { encoding: 'utf-8', timeout: 800 },
      (err, stdout) => {
        if (err || !stdout) {
          done(false)
          return
        }
        const pids = stdout
          .trim()
          .split('\n')
          .map((p) => parseInt(p.trim(), 10))
          .filter((p) => !isNaN(p) && p !== process.pid)
        done(pids.length > 0)
      }
    )
  } else {
    exec('pgrep -x marknotepro || pgrep -f "marknotepro"', { encoding: 'utf-8', timeout: 800 }, (err, stdout) => {
      if (err || !stdout) {
        done(false)
        return
      }
      const pids = stdout
        .trim()
        .split('\n')
        .map((p) => parseInt(p.trim(), 10))
        .filter((p) => !isNaN(p) && p !== process.pid)
      done(pids.length > 0)
    })
  }
}

const refreshMarkShotHisProcessCache = (force = false): void => {
  const now = Date.now()
  if (markShotHisCheckInFlight) return
  if (!force && now - lastMarkShotHisCheckAt < PROCESS_SCAN_COOLDOWN_MS) return
  if (checkHeartbeatPidFile('markshothis.json')) {
    markShotHisProcessCache = true
    lastMarkShotHisCheckAt = now
    return
  }
  markShotHisCheckInFlight = true
  lastMarkShotHisCheckAt = now
  const done = (running: boolean): void => {
    markShotHisProcessCache = running
    markShotHisCheckInFlight = false
  }
  if (process.platform === 'win32') {
    execFile(
      'tasklist.exe',
      ['/FI', 'IMAGENAME eq markshothis.exe', '/NH'],
      { encoding: 'utf-8', timeout: 1000, windowsHide: true },
      (err, stdout) => {
        done(!err && !!stdout && /markshothis\.exe/i.test(stdout))
      }
    )
  } else if (process.platform === 'darwin') {
    exec(
      'pgrep -x MarkShotHis || pgrep -f "MarkShotHis.app/Contents/MacOS" || pgrep -f "markshothis/out/main"',
      { encoding: 'utf-8', timeout: 800 },
      (err, stdout) => {
        if (err || !stdout) {
          done(false)
          return
        }
        const pids = stdout
          .trim()
          .split('\n')
          .map((p) => parseInt(p.trim(), 10))
          .filter((p) => !isNaN(p) && p !== process.pid)
        done(pids.length > 0)
      }
    )
  } else {
    exec('pgrep -x markshothis || pgrep -f "markshothis"', { encoding: 'utf-8', timeout: 800 }, (err, stdout) => {
      if (err || !stdout) {
        done(false)
        return
      }
      const pids = stdout
        .trim()
        .split('\n')
        .map((p) => parseInt(p.trim(), 10))
        .filter((p) => !isNaN(p) && p !== process.pid)
      done(pids.length > 0)
    })
  }
}

/**
 * Check whether MarkNotePro companion app is actively running.
 * Priority rule: If MarkNotePro or MarkShotHis is active, MarkTextPro yields global shortcuts to prevent conflicts.
 */
export const isMarkNoteProRunning = (): boolean => {
  if (checkHeartbeatPidFile('marknotepro.json')) return true
  refreshMarkNoteProProcessCache()
  return markNoteProProcessCache
}

/**
 * Check whether MarkShotHis standalone utility is actively running.
 * Priority rule: If MarkShotHis is active, MarkTextPro yields global shortcuts to prevent conflicts.
 */
export const isMarkShotHisRunning = (): boolean => {
  if (checkHeartbeatPidFile('markshothis.json')) return true
  refreshMarkShotHisProcessCache()
  return markShotHisProcessCache
}

let coordinationTimer: NodeJS.Timeout | null = null
let isShortcutsRegisteredByMarkText = false
let fastNoteHandler: (() => void) | null = null

const screenshotShortcuts = [
  'Control+Shift+1',
  'Command+Shift+1',
  'Control+Shift+F1',
  'Command+Shift+F1',
  'CommandOrControl+Shift+1',
  'CommandOrControl+Shift+F1'
]

const fastNoteShortcuts = isOsx
  ? [
      'Control+Shift+2',
      'Command+Shift+2',
      'Control+Shift+F2',
      'Command+Shift+F2'
    ]
  : ['Control+Shift+2', 'Control+Shift+F2']

const clipboardShortcuts = [
  'Control+Shift+3',
  'Command+Shift+3',
  'Control+Shift+F3',
  'Command+Shift+F3',
  'CommandOrControl+Shift+3',
  'CommandOrControl+Shift+F3'
]

const unregisterOurShortcuts = (): void => {
  if (!isShortcutsRegisteredByMarkText) return
  log.info('[GlobalShortcuts] Yielding / unregistering global shortcuts in MarkTextPro...')
  for (const s of screenshotShortcuts) {
    try {
      globalShortcut.unregister(s)
    } catch {}
  }
  for (const s of fastNoteShortcuts) {
    try {
      globalShortcut.unregister(s)
    } catch {}
  }
  for (const s of clipboardShortcuts) {
    try {
      globalShortcut.unregister(s)
    } catch {}
  }
  isShortcutsRegisteredByMarkText = false
}

const registerOurShortcuts = (): void => {
  if (isShortcutsRegisteredByMarkText) return

  const captureManager = getCaptureWindowManager()
  const clipboardModal = getClipboardModalWindow()

  // 1. Screenshot shortcuts: 1 (Ctrl+Shift+1 / Cmd+Shift+1 / F1)
  // On macOS: use native Cocoa mode; On non-macOS: use Electron mode
  // Conflict avoidance rule: If MarkNotePro or MarkShotHis is running, MarkTextPro yields shortcut 1.
  for (const shortcut of screenshotShortcuts) {
    try {
      if (!globalShortcut.isRegistered(shortcut)) {
        globalShortcut.register(shortcut, () => {
          if (isMarkNoteProRunning() || isMarkShotHisRunning()) {
            log.info(`[GlobalShortcut] MarkNotePro or MarkShotHis is active. MarkTextPro yields shortcut 1 (${shortcut}).`)
            return
          }
          log.info(`[GlobalShortcut] 🔥 MarkTextPro triggered screen capture via: ${shortcut} (isOsx=${isOsx})`)
          if (isOsx) {
            getMacNativeHelper().startCapture()
          } else {
            captureManager.startCapture(false)
          }
        })
      }
    } catch (e) {
      log.warn(`[GlobalShortcut] Error registering ${shortcut}:`, e)
    }
  }

  // 2. Fast Note shortcuts: 2 ONLY (Ctrl+Shift+2 / Cmd+Shift+2 / F2)
  // Conflict avoidance rule: If MarkNotePro is running, MarkTextPro yields shortcut 2.
  for (const shortcut of fastNoteShortcuts) {
    try {
      if (!globalShortcut.isRegistered(shortcut)) {
        globalShortcut.register(shortcut, () => {
          if (isMarkNoteProRunning()) {
            log.info(`[GlobalShortcut] MarkNotePro is active. MarkTextPro yields shortcut 2 (${shortcut}).`)
            return
          }
          log.info(`[GlobalShortcut] 🔥 MarkTextPro triggered fast note via: ${shortcut} (isOsx=${isOsx})`)
          fastNoteHandler?.()
        })
      }
    } catch (e) {
      log.warn(`[GlobalShortcut] Error registering ${shortcut}:`, e)
    }
  }

  // 3. Clipboard History shortcuts: 3 ONLY (Ctrl+Shift+3 / Cmd+Shift+3 / F3)
  // On macOS: use native Cocoa mode; On non-macOS: use Electron mode
  // Conflict avoidance rule: If MarkNotePro or MarkShotHis is running, MarkTextPro yields shortcut 3.
  for (const shortcut of clipboardShortcuts) {
    try {
      if (!globalShortcut.isRegistered(shortcut)) {
        globalShortcut.register(shortcut, () => {
          if (isMarkNoteProRunning() || isMarkShotHisRunning()) {
            log.info(`[GlobalShortcut] MarkNotePro or MarkShotHis is active. MarkTextPro yields shortcut 3 (${shortcut}).`)
            return
          }
          log.info(`[GlobalShortcut] 🔥 MarkTextPro triggered clipboard modal via: ${shortcut} (isOsx=${isOsx})`)
          if (isOsx && !isMacTestingWindowsClipboard()) {
            getMacNativeHelper().toggleClipboard()
          } else {
            void clipboardModal.toggle(false)
          }
        })
      }
    } catch (e) {
      log.warn(`[GlobalShortcut] Error registering ${shortcut}:`, e)
    }
  }

  isShortcutsRegisteredByMarkText = true
  log.info('[GlobalShortcuts] MarkTextPro successfully registered global shortcuts')
}

export interface GlobalShortcutsOptions {
  onFastNote?: () => void
}

export const registerGlobalShortcuts = (options: GlobalShortcutsOptions = {}): void => {
  fastNoteHandler = options.onFastNote ?? null
  writePidFile()

  if (isOsx) {
    try {
      getMacNativeHelper().ensureRunning()
    } catch (err) {
      log.warn('[GlobalShortcuts] Failed to start macNativeHelper on startup:', err)
    }
  }

  // Initial check on startup (PID heartbeat first; fallback scan throttled to 30s)
  refreshMarkNoteProProcessCache(true)
  refreshMarkShotHisProcessCache(true)
  const isOtherActive = isMarkNoteProRunning() || isMarkShotHisRunning()
  if (isOtherActive) {
    log.info('[GlobalShortcuts] MarkNotePro or MarkShotHis is active. MarkTextPro yields global hotkeys.')
    unregisterOurShortcuts()
  } else {
    registerOurShortcuts()
  }

  // Dynamic coordination interval (re-checks every 5 seconds)
  if (coordinationTimer) clearInterval(coordinationTimer)
  coordinationTimer = setInterval(() => {
    const active = isMarkNoteProRunning() || isMarkShotHisRunning()
    if (active && isShortcutsRegisteredByMarkText) {
      log.info('[GlobalShortcuts] Detected MarkNotePro or MarkShotHis launch. MarkTextPro yielding global hotkeys.')
      unregisterOurShortcuts()
    } else if (!active && !isShortcutsRegisteredByMarkText) {
      log.info('[GlobalShortcuts] MarkNotePro and MarkShotHis are not active. MarkTextPro claiming global hotkeys.')
      registerOurShortcuts()
    }
  }, 5000)

  app.on('will-quit', () => {
    removePidFile()
    if (coordinationTimer) {
      clearInterval(coordinationTimer)
      coordinationTimer = null
    }
    unregisterOurShortcuts()
  })
}
