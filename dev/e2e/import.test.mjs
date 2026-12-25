import {afterAll, beforeAll, expect, test} from 'vitest'

import {
  API,
  BLOCKED_IMAGE,
  documentsTitled,
  documentTitled,
  drawing,
  dropFiles,
  mutate,
  openStudio,
  openTool,
  row,
  toMapping,
} from './studio.mjs'

let studio
beforeAll(async () => {
  studio = await openStudio()
})
afterAll(() => studio.browser.close())

const svg = (name) => ({
  name,
  mimeType: 'image/svg+xml',
  buffer: Buffer.from(drawing(name, '#1e3d2f', '#b9c7b6')),
})

test('imports a post as a draft, after the editor fixes it', async () => {
  const {page} = studio
  const title = `Draft flow ${Date.now()}`
  await openTool(page)
  await dropFiles(page, [
    {
      name: 'post.md',
      content: `---\ntitle: ${title}\ndate: 03/04/2026\ntags: [gardening, Food]\nauthor: Robin Vale\nintroduction: Hello there\nmood: calm\n---\n\nSome **bold** text.\n\n![Pot](pot.svg)\n\n- One\n  - Two\n`,
    },
  ])
  await page.getByText('mood', {exact: true}).waitFor()
  await toMapping(page)

  expect(await row(page, 'date').innerText()).toContain('This could be March 4 or April 3, 2026')
  await row(page, 'date').getByRole('textbox').fill('2026-04-03')
  expect(await row(page, 'date').innerText()).toContain('Mapped')

  expect(await row(page, 'introduction').innerText()).toContain('Unmatched')
  await row(page, 'introduction').getByRole('combobox').selectOption('excerpt')
  expect(await row(page, 'introduction').innerText()).toContain('Mapped')
  await row(page, 'mood').getByRole('combobox').selectOption({label: 'Do not import'})

  await page.getByLabel('Upload pot.svg').last().setInputFiles(svg('pot.svg'))
  await page.getByLabel('Add Main image').last().setInputFiles(svg('cover.svg'))
  await page.getByText('Everything is matched.').waitFor()

  await page.getByRole('button', {name: 'Import as draft'}).click()
  await page.getByText('mood: calm').waitFor()
  await page.getByRole('button', {name: 'Confirm and create draft'}).click()
  await page.getByRole('heading', {name: 'Post draft created'}).waitFor()

  const document = await documentTitled(title)
  expect(document).toMatchObject({
    _type: 'post',
    slug: {current: title.toLowerCase().replaceAll(' ', '-')},
    publishedAt: '2026-04-03T12:00:00.000Z',
    excerpt: 'Hello there',
    author: {_ref: 'author-robin'},
    categories: [{_ref: 'category-gardening'}, {_ref: 'category-food'}],
    mainImage: {asset: {_ref: expect.stringMatching(/^image-/)}},
  })
  expect(document._id).toMatch(/^drafts\./)
  expect(document.mood).toBeUndefined()
  expect(document.body.map((block) => block.listItem ?? block._type)).toEqual([
    'block',
    'image',
    'bullet',
    'bullet',
  ])
  expect(document.body[1]).toMatchObject({
    alt: 'Pot',
    asset: {_ref: expect.stringMatching(/^image-/)},
  })

  await page.getByRole('link', {name: 'Open in the editor'}).click()
  await page.getByTestId('field-title').waitFor()
  expect(await page.getByTestId('field-title').getByRole('textbox').inputValue()).toBe(title)
})

test('explains a blocked remote image, takes an upload instead, and publishes', async () => {
  const {page} = studio
  const title = `Publish flow ${Date.now()}`
  await openTool(page)
  await dropFiles(page, [
    {
      name: 'harbour.md',
      content: `---\ntitle: ${title}\ncover: https://images.example.com/a.svg\n---\n\n![Harbour](${BLOCKED_IMAGE})\n`,
    },
  ])
  await toMapping(page)
  await page.getByText(/does not let other sites copy its images \(a CORS rule\)/).waitFor()
  await page.getByText('Fetched from the web. It will be copied to Sanity.').waitFor()
  await page.getByLabel('Upload harbour.svg').last().setInputFiles(svg('harbour.svg'))

  await page.getByRole('button', {name: 'Publish', exact: true}).click()
  await page.getByText('Everything in the file will be imported.').waitFor()
  await page.getByRole('button', {name: 'Confirm and publish'}).click()
  await page.getByRole('heading', {name: 'Post published'}).waitFor()
  const document = await documentTitled(title)
  expect(document._id).not.toMatch(/^drafts\./)
  expect(document.mainImage.asset._ref).toMatch(/^image-/)
  expect(document.body[0].asset._ref).toMatch(/^image-/)
})

test('keeps the mapping when Sanity refuses, and works on a second try', async () => {
  const {page} = studio
  const name = `Refused ${Date.now()}`
  await openTool(page)
  await dropFiles(page, [{name: 'note.md', content: `---\nname: ${name}\n---\n\nText`}])
  await toMapping(page)
  await page.getByLabel('Document type').selectOption('note')
  await page.getByRole('button', {name: 'Import as draft'}).click()
  await fetch(`${API}/mock/fail-next?type=note&status=403&message=Insufficient%20permissions`)
  await page.getByRole('button', {name: 'Confirm and create draft'}).click()
  await page.getByText('Your role does not allow creating the draft.').waitFor()
  expect(await documentTitled(name)).toBeUndefined()
  await page.getByRole('button', {name: 'Confirm and create draft'}).click()
  await page.getByRole('heading', {name: 'Note draft created'}).waitFor()
  expect(await documentTitled(name)).toMatchObject({text: 'Text'})
})

test('a draft whose reply was lost is found again, with the edits made to it', async () => {
  const {page} = studio
  const name = `Lost reply ${Date.now()}`
  await openTool(page)
  await dropFiles(page, [{name: 'note.md', content: `---\nname: ${name}\n---\n\nText`}])
  await toMapping(page)
  await page.getByLabel('Document type').selectOption('note')
  await page.getByRole('button', {name: 'Import as draft'}).click()
  await fetch(`${API}/mock/fail-next?type=note&lostReply=true`)
  await page.getByRole('button', {name: 'Confirm and create draft'}).click()
  await page.getByText('The connection to Sanity was lost while creating the draft.').waitFor()
  expect(await page.getByText('Nothing was created').count()).toBe(0)

  const saved = await documentTitled(name)
  await mutate({patch: {id: saved._id, set: {text: 'Edited by someone else'}}})
  await page.getByRole('button', {name: 'Confirm and create draft'}).click()
  await page.getByRole('heading', {name: 'Note draft was already created'}).waitFor()
  await page.getByText(/An earlier try had already saved it/).waitFor()
  expect(await documentsTitled(name)).toMatchObject([
    {_id: saved._id, text: 'Edited by someone else'},
  ])
})

test('publishing again after a lost reply is not blocked by its own slug', async () => {
  const {page} = studio
  const title = `Lost publish ${Date.now()}`
  await openTool(page)
  await dropFiles(page, [{name: 'post.md', content: `---\ntitle: ${title}\n---\n\nText`}])
  await toMapping(page)
  await page.getByRole('button', {name: 'Publish', exact: true}).click()
  await fetch(`${API}/mock/fail-next?type=post&lostReply=true`)
  await page.getByRole('button', {name: 'Confirm and publish'}).click()
  await page.getByText('The connection to Sanity was lost while publishing.').waitFor()

  await page.getByRole('button', {name: 'Back'}).click()
  await page.getByRole('button', {name: 'Publish', exact: true}).click()
  await page.getByRole('button', {name: 'Confirm and publish'}).click()
  await page.getByRole('heading', {name: 'Post was already published'}).waitFor()
  expect(await documentsTitled(title)).toHaveLength(1)
})

test('an author with a comma in the name is linked, or reported', async () => {
  const {page} = studio
  await mutate({createOrReplace: {_id: 'author-ana', _type: 'author', name: 'Reyes, Ana'}})
  await openTool(page)
  await dropFiles(page, [
    {name: 'post.md', content: '---\ntitle: Comma\nauthor: "Vale, Robin"\n---\n\nText'},
  ])
  await toMapping(page)
  await row(page, 'author').getByText('"Vale, Robin" was not found in Sanity').waitFor()
  await row(page, 'author').getByRole('textbox').fill('Reyes, Ana')
  await row(page, 'author').getByText('Mapped').waitFor()
  await page.getByRole('button', {name: 'Import as draft'}).and(page.locator(':enabled')).click()
  await page.getByLabel('Import summary').waitFor()
  await page.getByText('Reyes, Ana').waitFor()
})

test('the browser reported no errors from the plugin', () => {
  expect(studio.errors.filter((error) => /markdown-porter|\/src\/|mdp/.test(error))).toEqual([])
})
