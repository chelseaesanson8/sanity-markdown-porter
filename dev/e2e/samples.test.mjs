import {readdirSync, readFileSync} from 'node:fs'
import {afterAll, beforeAll, expect, test} from 'vitest'
import {dropFiles, openStudio, openTool, toMapping} from './studio.mjs'

let studio
beforeAll(async () => {
  studio = await openStudio()
})
afterAll(() => studio.browser.close())

test('every sample file reaches the mapping screen or a clear message', async () => {
  const {page} = studio
  const folder = new URL('../../samples/', import.meta.url)
  const outcomes = {}
  for (const name of readdirSync(folder).filter((file) => file.endsWith('.md'))) {
    await openToolAgain(page)
    await dropFiles(page, [{name, content: readFileSync(new URL(name, folder), 'utf8')}])
    const preview = page.getByRole('heading', {name: 'Check the file'})
    const alert = page.getByText(`Fix ${name}, then drop it here again.`)
    await preview.or(alert).waitFor()
    if (await alert.isVisible()) outcomes[name] = 'message'
    else {
      await toMapping(page)
      outcomes[name] = 'mapped'
    }
  }
  const messages = Object.keys(outcomes).filter((name) => outcomes[name] === 'message')
  expect(Object.keys(outcomes)).toHaveLength(22)
  expect(messages.map((name) => name.slice(0, 2))).toEqual(['10', '11', '12', '21', '22'])
})

async function openToolAgain(page) {
  if (!page.url().includes('markdown-porter')) await openTool(page)
  for (const button of ['Back', 'Back']) {
    if (await page.getByRole('button', {name: button}).isVisible())
      await page.getByRole('button', {name: button}).click()
  }
  await page.getByRole('heading', {name: 'Import a markdown file'}).waitFor()
}
