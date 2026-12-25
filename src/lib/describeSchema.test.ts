import {expect, test} from 'vitest'

import {describeSchema} from './describeSchema'
import {schema, typeNamed} from './testSchemas'

test('reads field kinds from a compiled schema', () => {
  const kinds = Object.fromEntries(typeNamed('post').fields.map(({name, kind}) => [name, kind]))
  expect(kinds).toEqual({
    title: 'string',
    slug: 'slug',
    publishedAt: 'datetime',
    excerpt: 'text',
    mainImage: 'image',
    categories: 'array',
    featured: 'boolean',
    body: 'portableText',
  })
})

test('reads what a Portable Text field accepts', () => {
  const body = typeNamed('post').fields.find(({name}) => name === 'body')?.body
  expect(body).toMatchObject({
    blockName: 'block',
    lists: ['bullet', 'number'],
    link: {name: 'link', hrefField: 'href'},
    code: {name: 'code', codeField: 'code', languageField: 'language'},
    image: {name: 'image', altField: 'alt', captionField: 'caption'},
    table: {name: 'table', rowName: 'tableRow'},
    divider: 'divider',
  })
  expect(body?.decorators).toContain('strong')
  expect(typeNamed('article').fields.find(({name}) => name === 'content')?.body).toEqual({
    blockName: 'block',
    styles: ['normal', 'h2'],
    lists: ['bullet'],
    decorators: ['strong'],
  })
})

test('reads references, slugs and choices', () => {
  const [post, article] = [typeNamed('post').fields, typeNamed('article').fields]
  expect(post.find(({name}) => name === 'categories')).toMatchObject({
    referenceTo: ['category'],
    item: {kind: 'reference'},
  })
  expect(post.find(({name}) => name === 'slug')).toMatchObject({
    slugSource: 'title',
    slugMaxLength: 40,
  })
  expect(article.find(({name}) => name === 'status')?.list).toEqual([
    {title: 'In review', value: 'review'},
    {title: 'draft', value: 'draft'},
  ])
})

test('lists document types, limited by the config', () => {
  const all = describeSchema(schema, null).map(({name}) => name)
  expect(all).toEqual(expect.arrayContaining(['post', 'article', 'note', 'category']))
  expect(all.some((name) => name.startsWith('sanity.') || name === 'document')).toBe(false)
  expect(
    describeSchema(schema, ['article', 'blockContent', 'missing']).map(({name}) => name),
  ).toEqual(['article'])
})
