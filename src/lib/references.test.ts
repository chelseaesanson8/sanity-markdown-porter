import {expect, test} from 'vitest'

import type {DocumentTypeInfo, MappingRow} from '../types'
import {buildDocument, parseBodyFor, wantedReferences} from './buildDocument'
import {parseMarkdown} from './parseMarkdown'

const type: DocumentTypeInfo = {
  name: 'post',
  title: 'Post',
  fields: [
    {
      name: 'author',
      title: 'Author',
      kind: 'reference',
      typeName: 'reference',
      referenceTo: ['author'],
    },
    {
      name: 'categories',
      title: 'Categories',
      kind: 'array',
      typeName: 'array',
      item: {kind: 'reference', typeName: 'reference'},
      referenceTo: ['category'],
    },
  ],
}

/** Works like the Studio: only names that were asked for have an answer. */
function link(target: string, text: string, known: Record<string, string>) {
  const rows = [{id: 'row', source: 'frontmatter', label: target, text, target}] as MappingRow[]
  const answers: Record<string, string | null> = {}
  for (const {names} of wantedReferences(rows, type)) {
    for (const name of names) answers[name] = known[name] ?? null
  }
  const parsed = parseMarkdown('Text')
  const {document, problems} = buildDocument({
    parsed,
    type,
    rows,
    body: parseBodyFor(parsed, false),
    images: {},
    lookupReference: (_, name) => answers[name],
  })
  return {asked: Object.keys(answers), value: document[target], problem: problems.row}
}

test.each(['Vale, Robin', 'Vale; Robin', '"Vale, Robin"', '[[Vale, Robin]]', '#one #two'])(
  'a single link that is not found shows a problem: %s',
  (text) => {
    const {value, problem} = link('author', text, {})
    expect(value).toBeUndefined()
    expect(problem).toMatch(/was not found in Sanity/)
  },
)

test('a single link with a comma in its name is looked up whole, and linked', () => {
  const {asked, value, problem} = link('author', 'Vale, Robin', {'Vale, Robin': 'author-robin'})
  expect(asked).toEqual(['Vale, Robin'])
  expect(value).toEqual({_type: 'reference', _ref: 'author-robin'})
  expect(problem).toBeUndefined()
})

test('a list of links is still split on commas', () => {
  const {asked, value} = link('categories', 'Food, Travel', {Food: 'c-food', Travel: 'c-travel'})
  expect(asked).toEqual(['Food', 'Travel'])
  expect(value).toMatchObject([{_ref: 'c-food'}, {_ref: 'c-travel'}])
})
