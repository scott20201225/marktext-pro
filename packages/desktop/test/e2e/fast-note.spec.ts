import { expect, test } from '@playwright/test'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import type { ElectronApplication, Page } from 'playwright'
import { expectNoRendererErrors, launchElectron } from './helpers'

const formatLocalDate = (d = new Date()): string => {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}${month}${day}`
}

test.describe('FastNote sidebar trigger and workspace creation', () => {
  let app: ElectronApplication
  let page: Page
  let workspaceDir = ''

  test.beforeAll(async () => {
    workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'marktextpro-fastnote-e2e-'))
    await fs.outputFile(path.join(workspaceDir, 'ExistingNotes', 'kept.md'), '# Existing\n')

    const launched = await launchElectron([], { suppressErrorDialog: true })
    app = launched.app
    page = launched.page
    await page.waitForSelector('li[data-sidebar-id="fastNote"]', { state: 'visible', timeout: 15000 })
    await page.evaluate((dir) => {
      window.electron.ipcRenderer.send('mt::reload-workspace', dir)
    }, workspaceDir)
  })

  test.afterAll(async () => {
    if (app) {
      await app.close()
    }
    if (workspaceDir) {
      await fs.remove(workspaceDir)
    }
  })

  test('places FastNote above LAN Share with shortcut 2 and creates sequential notes in workspace/Documents/FastNotes', async () => {
    await page.waitForSelector('li[data-sidebar-id="fastNote"]', { state: 'visible', timeout: 15000 })

    const sidebarIds = await page.locator('.side-bar .left-column ul:first-child > li').evaluateAll((els) =>
      els.map((el) => el.getAttribute('data-sidebar-id'))
    )
    const fastNoteIdx = sidebarIds.indexOf('fastNote')
    const lanShareIdx = sidebarIds.indexOf('lanShare')
    expect(fastNoteIdx).toBeGreaterThan(-1)
    expect(lanShareIdx).toBe(fastNoteIdx + 1)

    const fastNoteLabel = await page.locator('li[data-sidebar-id="fastNote"]').getAttribute('aria-label')
    const clipboardLabel = await page.locator('li[data-sidebar-id="clipboardHistory"]').getAttribute('aria-label')
    expect(fastNoteLabel).toContain('Shift+2')
    expect(clipboardLabel).toContain('Shift+3')

    // Expand an existing folder first to verify FastNote does not collapse already-expanded folders.
    const existingFolder = page.locator('.side-bar .folder-name', { hasText: 'ExistingNotes' }).first()
    await existingFolder.waitFor({ state: 'visible', timeout: 15000 })
    await existingFolder.locator('.icon-arrow').click()
    await page.locator('.side-bar .side-bar-file', { hasText: 'kept.md' }).waitFor({ state: 'visible', timeout: 10000 })

    const dateStr = formatLocalDate()
    const expected1 = `FastNote${dateStr}0001.md`
    const expected2 = `FastNote${dateStr}0002.md`
    const filePath1 = path.join(workspaceDir, 'Documents', 'FastNotes', expected1)
    const filePath2 = path.join(workspaceDir, 'Documents', 'FastNotes', expected2)

    await page.locator('li[data-sidebar-id="fastNote"]').click()
    await page.waitForFunction(
      (name) => Array.from(document.querySelectorAll('.tabs-container > li .tab-title')).some((el) => el.textContent?.includes(name)),
      expected1,
      { timeout: 10000 }
    )
    expect(await fs.pathExists(filePath1)).toBe(true)

    // Verify existing expanded folder remains expanded and new FastNote is visible in tree.
    await expect(page.locator('.side-bar .side-bar-file', { hasText: 'kept.md' })).toBeVisible()
    await expect(page.locator('.side-bar .side-bar-file', { hasText: expected1 })).toBeVisible({ timeout: 10000 })

    // Second click creates sequence 0002.
    await page.locator('li[data-sidebar-id="fastNote"]').click()
    await page.waitForFunction(
      (name) => Array.from(document.querySelectorAll('.tabs-container > li .tab-title')).some((el) => el.textContent?.includes(name)),
      expected2,
      { timeout: 10000 }
    )
    expect(await fs.pathExists(filePath2)).toBe(true)
    await expect(page.locator('.side-bar .side-bar-file', { hasText: expected2 })).toBeVisible({ timeout: 10000 })

    await expectNoRendererErrors(app)
  })
})
