import {expect, test} from 'vitest'

import {slugify} from './slugify'

test.each([
  ['Hello World', 'hello-world'],
  ['  --Trim me!-- ', 'trim-me'],
  ['Crème Brûlée & Smørrebrød: Größe 🍮', 'creme-brulee-and-smorrebrod-grosse'],
  ["Don't stop", 'dont-stop'],
  ['日本語 タイトル', '日本語-タイトル'],
  ['🍮', ''],
])('%s', (input, expected) => expect(slugify(input)).toBe(expected))

test('cuts long titles at a word', () => {
  expect(slugify('one two three four five', 15)).toBe('one-two-three')
  expect(slugify('one two three four', 13)).toBe('one-two-three')
  expect(slugify('a'.repeat(200))).toHaveLength(96)
})
