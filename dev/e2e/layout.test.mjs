import {afterAll, beforeAll, expect, test} from 'vitest'
import {BLOCKED_IMAGE, dropFiles, openStudio, openTool, toMapping} from './studio.mjs'

let studio
beforeAll(async () => {
  studio = await openStudio({viewport: {width: 390, height: 800}})
})
afterAll(() => studio.browser.close())

const fits = (page) =>
  page.locator('.mdp').evaluate((element) => element.scrollWidth <= element.clientWidth)

test('fits a phone screen on every step, and works by keyboard', async () => {
  const {page} = studio
  await openTool(page)
  expect(await fits(page)).toBe(true)
  await dropFiles(page, [
    {
      name: 'a.md',
      content: `---\ntitle: A title with averyveryveryveryveryveryverylongwordinside it\nurl: https://example.com/${'long/'.repeat(30)}\n---\n\n![x](${BLOCKED_IMAGE})\n\n| a | b | c |\n|--|--|--|\n| ${'wide '.repeat(20)} | 2 | 3 |\n\n\`\`\`\n${'code '.repeat(60)}\n\`\`\``,
    },
  ])
  await page.getByRole('heading', {name: 'Check the file'}).waitFor()
  // Focus starts on the new title, so Tab goes to the content of the step.
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Check the file')
  expect(await fits(page)).toBe(true)
  await toMapping(page)
  expect(await fits(page)).toBe(true)
  await page.getByRole('button', {name: 'Import as draft'}).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('heading', {name: 'Confirm the import'}).waitFor()
  expect(await fits(page)).toBe(true)
})
