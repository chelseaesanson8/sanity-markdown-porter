/// <reference types="vite/client" />

import {describe, expect, test} from 'vitest'

import type {ImageState} from '../types'
import {
  buildDocument,
  buildRows,
  findSlugText,
  headingIsUsed,
  parseBodyFor,
  PENDING_ASSET,
  resolveAssets,
  suggestType,
} from './buildDocument'
import {cleanImageSource, initialImage} from './images'
import {MarkdownFileError, parseMarkdown} from './parseMarkdown'
import {typeNamed} from './testSchemas'
import {findImages, isSpan, isTextBlock} from './toPortableText'

const contents = import.meta.glob<string>('../../samples/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const files = Object.keys(contents).map((path) => path.replace('../../samples/', ''))
const read = (name: string) => contents[`../../samples/${name}`]

const categories: Record<string, string> = {
  herbs: 'cat-herbs',
  gardening: 'cat-gardening',
  Stationery: 'cat-stationery',
}

/** The whole import, short of writing to Sanity. Every image is treated as supplied. */
function run(name: string, typeName = 'post') {
  const parsed = parseMarkdown(read(name), name)
  const type = typeNamed(typeName)
  const rows = buildRows(parsed, type)
  const body = parseBodyFor(parsed, headingIsUsed(rows))
  const images: Record<string, ImageState> = {}
  const sources = findImages(body.blocks).map((image) => image.src)
  for (const row of rows) {
    const field = type.fields.find((item) => item.name === row.target)
    if (field?.kind === 'image' && !row.ignored) sources.push(cleanImageSource(row.text))
  }
  for (const src of sources)
    images[src] = {...initialImage(src, 1), status: 'ready', file: new Blob()}
  const lookupReference = (_: string[], value: string) => categories[value] ?? null
  return {
    parsed,
    rows,
    type,
    images,
    ...buildDocument({parsed, body, type, rows, images, lookupReference}),
  }
}

function text(document: Record<string, unknown>): string {
  const blocks = (document.body ?? []) as {_type: string; _key: string}[]
  return blocks
    .map((block) =>
      isTextBlock(block)
        ? block.children.map((c) => (isSpan(c) ? c.text : '')).join('')
        : `[${block._type}]`,
    )
    .join('\n')
}

const FAILING: Record<string, RegExp> = {
  '10-broken-yaml.md': /mistake on line 2/,
  '11-unclosed-frontmatter.md': /never closed/,
  '12-duplicate-keys.md': /mistake on line 3/,
  '21-toml.md': /TOML/,
  '22-empty.md': /empty/,
}

describe('every sample imports, or fails with a clear message', () => {
  test.each(files)('%s', (name) => {
    if (FAILING[name]) {
      let error: unknown
      try {
        parseMarkdown(read(name), name)
      } catch (cause) {
        error = cause
      }
      expect(error).toBeInstanceOf(MarkdownFileError)
      expect((error as MarkdownFileError).message).toMatch(FAILING[name])
      expect((error as MarkdownFileError).detail).toBeTruthy()
      return
    }
    for (const type of ['post', 'article', 'note']) {
      const {document, uploads} = run(name, type)
      const ids = Object.fromEntries(uploads.map((src, index) => [src, `image-${index}`]))
      const final = resolveAssets(document, ids)
      expect(final._type).toBe(type)
      expect(JSON.stringify(final)).not.toContain(PENDING_ASSET)
      expect(Object.keys(final).length).toBeGreaterThan(1)
    }
  })

  test('covers at least 15 files', () => expect(files.length).toBeGreaterThanOrEqual(15))
})

describe('details', () => {
  test('Obsidian note', () => {
    const {document, problems, images} = run('01-obsidian-basic.md')
    expect(document).toMatchObject({
      title: 'Growing Basil on a Windowsill',
      slug: {_type: 'slug', current: 'growing-basil-on-a-windowsill'},
      publishedAt: '2026-03-14T12:00:00.000Z',
      categories: [{_ref: 'cat-gardening'}, {_ref: 'cat-herbs'}],
      mainImage: {asset: {_ref: 'pending-upload:basil-window.png'}},
    })
    expect(problems).toEqual({})
    // The cover and the picture in the body are the same file, so it is asked for once.
    expect(Object.keys(images)).toEqual(['basil-window.png'])
  })

  test('Notion page without frontmatter', () => {
    const {document, parsed} = run('03-notion-export.md')
    expect(document.title).toBe('Autumn Reading List')
    expect(text(document)).not.toContain('Autumn Reading List')
    expect(text(document)).toContain('Tags: Books, Seasonal')
    expect(parsed.notices).toHaveLength(1)
  })

  test('Notion properties with frontmatter', () => {
    const {document} = run('04-notion-database-page.md')
    expect(document).toMatchObject({
      title: 'Choosing a Paper Notebook',
      excerpt: 'Paper weight matters more than the cover.',
      publishedAt: new Date(2026, 2, 5, 15).toISOString(),
      categories: [{_ref: 'cat-stationery'}],
    })
  })

  test.each([
    ['07-ambiguous-date.md', /March 4 or April 3/],
    ['08-impossible-date.md', /not a real calendar date/],
  ])('%s asks the editor', (name, message) => {
    const {document, problems, notices} = run(name)
    expect(document.publishedAt).toBeUndefined()
    expect(Object.values(problems)[0]).toMatch(message)
    expect(notices.some(({level}) => level === 'left-out')).toBe(true)
  })

  test('no title at all', () => {
    const {document, problems} = run('06-plain-text-only.md')
    expect(document.title).toBeUndefined()
    expect(Object.values(problems)).toEqual(['There is no title to make a slug from.'])
  })

  test('categories that do not exist are named', () => {
    expect(Object.values(run('15-code.md').problems)[0]).toMatch(/"code", "typescript"/)
  })

  test('unmapped fields are listed as left out', () => {
    const {notices, document} = run('19-everything-inline.md')
    expect(notices.filter(({level}) => level === 'left-out').map(({message}) => message)).toEqual([
      expect.stringMatching(/^seo: /),
    ])
    expect(document.featured).toBe(true)
    expect(text(document)).toContain('underline')
    expect(text(document)).toContain('[1] The note itself.')
    expect(text(document)).toContain('Some HTML text')
  })

  test('very long posts keep every paragraph', () => {
    const {document} = run('17-very-long.md')
    expect(document.body).toHaveLength(40 * 9)
  })

  test('Windows files and URL-style slugs', () => {
    expect(run('20-windows-bom.md').document).toMatchObject({
      title: 'Saved on Windows',
      slug: {current: 'saved-on-windows'},
    })
  })

  test('remote and local images', () => {
    expect(run('13-remote-images.md').uploads).toHaveLength(3)
    const {images} = run('14-local-images.md')
    expect(Object.values(images).map(({fileName}) => fileName)).toEqual([
      'one.png',
      'my holiday photo.jpg',
      'two words.png',
      'three.png',
    ])
  })

  test('a text field gets the markdown itself', () => {
    const {document} = run('16-nested-lists.md', 'note')
    expect(document.text).toBe(read('16-nested-lists.md').split('---\n')[2].trim())
  })
})

test('missing images are reported and left out of the document', () => {
  const parsed = parseMarkdown('---\ntitle: T\n---\n\n![a](a.png)\n\nText')
  const type = typeNamed('post')
  const rows = buildRows(parsed, type)
  const {document, notices, uploads} = buildDocument({
    parsed,
    type,
    rows,
    body: parseBodyFor(parsed, false),
    images: {'a.png': initialImage('a.png', 1)},
    lookupReference: () => null,
  })
  expect(document.body).toHaveLength(1)
  expect(uploads).toEqual([])
  expect(notices).toContainEqual({level: 'left-out', message: 'Image: a.png'})
})

test('the slug follows the title until it is typed over', () => {
  const parsed = parseMarkdown('---\ntitle: One\n---\nText')
  const type = typeNamed('post')
  const rows = buildRows(parsed, type)
  const edit = (id: string, value: string) =>
    rows.map((row) => (row.id === id ? {...row, text: value, edited: true} : row))
  expect(findSlugText(rows, type)).toBe('one')
  expect(findSlugText(edit('frontmatter-0', 'Two words'), type)).toBe('two-words')
  expect(findSlugText(edit('slug', 'mine'), type)).toBe('mine')
})

test('suggests the type that fits', () => {
  const types = ['note', 'article', 'post'].map(typeNamed)
  expect(suggestType(parseMarkdown(read('01-obsidian-basic.md')), types)?.name).toBe('post')
  expect(
    suggestType(parseMarkdown('---\nheading: x\ntopics: [a]\nstatus: draft\n---\nText'), types)
      ?.name,
  ).toBe('article')
})
