import {describe, expect, test} from 'vitest'

import {
  autoMap,
  findBodyField,
  findFeaturedImageField,
  isCompatible,
  similarity,
} from './autoMapper'
import {typeNamed} from './testSchemas'

const post = typeNamed('post').fields
const article = typeNamed('article').fields
const from = (values: Record<string, unknown>) =>
  Object.entries(values).map(([key, value]) => ({key, value}))
const targets = (values: Record<string, unknown>, fields = post, aliases = {}) =>
  Object.fromEntries(
    autoMap(from(values), fields, {aliases}).mapped.map(({key, target, match}) => [
      key,
      [target, match],
    ]),
  )

describe('autoMap', () => {
  test('pass 1: exact names, whatever the casing', () => {
    expect(targets({title: 'x', 'Main Image': 'a.png', 'published-at': '2026-01-01'})).toEqual({
      title: ['title', 'exact'],
      'Main Image': ['mainImage', 'exact'],
      'published-at': ['publishedAt', 'exact'],
    })
  })

  test('pass 2: aliases and close spellings', () => {
    expect(targets({date: '2026-01-01', tags: ['a'], description: 'x', cover: 'a.png'})).toEqual({
      date: ['publishedAt', 'alias'],
      tags: ['categories', 'alias'],
      description: ['excerpt', 'alias'],
      cover: ['mainImage', 'alias'],
    })
    expect(targets({exerpt: 'x'})).toEqual({exerpt: ['excerpt', 'fuzzy']})
  })

  test('works against a schema with other names', () => {
    expect(
      targets(
        {title: 'x', slug: 'x', publishedAt: '2026-01-01', excerpt: 'x', tags: ['a']},
        article,
      ),
    ).toEqual({
      title: ['heading', 'alias'],
      slug: ['permalink', 'alias'],
      publishedAt: ['date', 'alias'],
      excerpt: ['summary', 'alias'],
      tags: ['topics', 'alias'],
    })
  })

  test('pass 3: a value that cannot fit is not mapped', () => {
    const result = autoMap(from({published: true, featured: 'maybe'}), post)
    expect(result.mapped).toEqual([])
    expect(result.unmatched).toEqual([
      {key: 'published', reason: 'The value does not fit the Published At field.'},
      {key: 'featured', reason: 'The value does not fit the Featured field.'},
    ])
  })

  test('pass 4: everything else is reported, never dropped', () => {
    const values = {title: 'x', headline: 'y', mood: 'calm', seo: {title: 'z'}}
    const {mapped, unmatched} = autoMap(from(values), post)
    expect(mapped).toHaveLength(1)
    expect(unmatched).toEqual([
      {key: 'headline', reason: 'Title is already filled by another field.'},
      {key: 'mood', reason: 'No field with a similar name.'},
      {key: 'seo', reason: 'Grouped values cannot be imported yet.'},
    ])
  })

  test('the best match wins a field, not the first', () => {
    expect(targets({created: '2026-01-01', publishedAt: '2026-01-02'})).toEqual({
      publishedAt: ['publishedAt', 'exact'],
    })
  })

  test('configured aliases come first', () => {
    expect(targets({kicker: 'x', excerpt: 'y'}, post, {kicker: ['excerpt']})).toEqual({
      kicker: ['excerpt', 'alias'],
    })
  })

  test('leaves reserved fields alone', () => {
    expect(autoMap(from({content: 'x'}), post, {reserved: ['body']}).mapped).toEqual([])
  })
})

test('unrelated names are not similar', () => {
  expect(similarity('mood', 'body')).toBeLessThan(0.75)
  expect(similarity('author', 'categories')).toBeLessThan(0.75)
  expect(similarity('state', 'date')).toBeLessThan(0.75)
})

test('finds body and featured image fields', () => {
  expect(findBodyField(post)?.name).toBe('body')
  expect(findBodyField(article)?.name).toBe('content')
  expect(findBodyField(article, 'summary')?.name).toBe('summary')
  expect(findBodyField(typeNamed('note').fields)?.name).toBe('text')
  expect(findFeaturedImageField(post)?.name).toBe('mainImage')
  expect(findFeaturedImageField(article)).toBeUndefined()
})

test('checks value shapes', () => {
  const field = (name: string) => post.find((item) => item.name === name)!
  expect(isCompatible(['a', 'b'], field('title'))).toBe(false)
  expect(isCompatible(['a', 'b'], field('categories'))).toBe(true)
  expect(isCompatible(3, field('featured'))).toBe(false)
})
