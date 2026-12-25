import {afterAll, beforeAll, expect, test} from 'vitest'
import {dropFiles, openStudio, openTool, row, toMapping} from './studio.mjs'

let studio
beforeAll(async () => {
  studio = await openStudio({scheme: 'light'})
})
afterAll(() => studio.browser.close())

test('says what is wrong with a file, then accepts a good one', async () => {
  const {page} = studio
  await openTool(page)
  const alert = page.getByRole('alert').filter({hasText: /./}).last()
  await dropFiles(page, [{name: 'photo.png', content: 'x'}])
  await page.getByText('photo.png is not a .md file.').waitFor()
  await dropFiles(page, [
    {name: 'a.md', content: 'a'},
    {name: 'b.md', content: 'b'},
  ])
  await page.getByText('One file at a time.').waitFor()
  await dropFiles(page, [
    {name: 'broken.md', content: '---\ntitle: "Open\ndate: 2026-01-01\n---\nText'},
  ])
  await page.getByText('The frontmatter has a mistake on line 2.').waitFor()
  expect(await alert.innerText()).toContain('A quote mark is opened but never closed.')
  await page
    .getByLabel('Markdown file')
    .setInputFiles({
      name: 'good.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Good\n\nText'),
    })
  await page.getByRole('heading', {name: 'Check the file'}).waitFor()
})

test('matches fields in a schema with other names, and moves a field between rows', async () => {
  const {page} = studio
  await openTool(page)
  await dropFiles(page, [
    {
      name: 'a.md',
      content: '---\ntitle: Other names\nsummary: Short\ntags: a, b\n---\n\n## Part\n\n> Quote',
    },
  ])
  await toMapping(page)
  await page.getByLabel('Document type').selectOption('article')
  const target = (label) => row(page, label).getByRole('combobox').inputValue()
  expect(await target('title')).toBe('heading')
  expect(await target('tags')).toBe('topics')
  expect(await target('Slug')).toBe('permalink')
  expect(await target('Body')).toBe('content')

  await row(page, 'summary').getByRole('combobox').selectOption('heading')
  expect(await row(page, 'title').innerText()).toContain('Heading is now filled by another row.')
  expect(await row(page, 'Slug').getByRole('textbox').inputValue()).toBe('short')

  await page.getByRole('button', {name: 'Import as draft'}).click()
  await page.getByText('title: Other names').waitFor()
  await page.getByText(/Headings became bold text/).waitFor()
  await page.getByText(/Quotes became normal text/).waitFor()
})

test('will not publish what the schema refuses', async () => {
  const {page} = studio
  await openTool(page)
  await dropFiles(page, [{name: 'a.md', content: 'Only a paragraph.'}])
  await toMapping(page)
  await page.getByLabel('Document type').selectOption('post')
  await page.getByRole('button', {name: 'Publish', exact: true}).click()
  await page.getByText('Fix these to publish').waitFor()
  expect(await page.getByRole('button', {name: 'Confirm and publish'}).isDisabled()).toBe(true)
})

test('warns about a slug that is already used', async () => {
  const {page} = studio
  await openTool(page)
  await dropFiles(page, [{name: 'a.md', content: '---\ntitle: Five Soups for a Cold Week\n---\nText'}])
  await toMapping(page)
  await page.getByLabel('Document type').selectOption('post')
  await page.getByText('Another Post already uses this slug.').waitFor()
  await row(page, 'Slug').getByRole('textbox').fill('five-more-soups')
  await page.getByText('Another Post already uses this slug.').waitFor({state: 'detached'})
})
