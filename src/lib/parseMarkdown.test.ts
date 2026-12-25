import {describe, expect, test} from 'vitest'

import {MarkdownFileError, parseMarkdown, readMarkdownFile} from './parseMarkdown'

const entries = (yaml: string) => parseMarkdown(`---\n${yaml}\n---\nBody`).frontmatter

function failure(run: () => unknown): MarkdownFileError {
  try {
    run()
  } catch (error) {
    if (error instanceof MarkdownFileError) return error
    throw error
  }
  throw new Error('Expected a MarkdownFileError')
}

describe('parseMarkdown', () => {
  test('splits fields and body', () => {
    const parsed = parseMarkdown('---\ntitle: Hello\ntags: [a, b]\n---\n\nText')
    expect(parsed.frontmatter).toEqual([
      {key: 'title', value: 'Hello', text: 'Hello'},
      {key: 'tags', value: ['a', 'b'], text: 'a, b'},
    ])
    expect(parsed.body.trim()).toBe('Text')
  })

  test('keeps values as typed', () => {
    expect(entries('version: 1.10')[0]).toMatchObject({value: 1.1, text: '1.10'})
    expect(entries('date: 2026-02-30')[0].text).toBe('2026-02-30')
    expect(entries('date: 2026-03-14 # check')[0].text).toBe('2026-03-14')
    expect(entries('cover: [[photo.png]]')[0].text).toBe('[[photo.png]]')
    expect(entries('empty:')[0]).toMatchObject({value: null, text: ''})
  })

  test('works in a browser, which has no Buffer', () => {
    const scope = globalThis as {Buffer?: unknown}
    const original = scope.Buffer
    delete scope.Buffer
    try {
      expect(entries('title: Hi')[0].text).toBe('Hi')
      expect('Buffer' in scope).toBe(false)
    } finally {
      scope.Buffer = original
    }
  })

  test('points at the line with the mistake', () => {
    const error = failure(() => parseMarkdown('---\ntitle: ok\ndate: : bad: [\n---\n'))
    expect(error.message).toBe('The frontmatter has a mistake on line 3.')
    expect(error.detail).toContain('date: : bad: [')
  })

  test('reports the same mistake on a second try', () => {
    const source = '---\ntitle: "open\n---\n'
    expect(failure(() => parseMarkdown(source)).message).toMatch(/mistake/)
    expect(failure(() => parseMarkdown(source)).message).toMatch(/mistake/)
  })

  test('never runs code from a file', () => {
    const parsed = parseMarkdown('---js\n{title: (globalThis.hacked = true)}\n---\nBody')
    expect(parsed.frontmatter).toEqual([])
    expect('hacked' in globalThis).toBe(false)
  })

  test('treats leading dividers as body', () => {
    expect(parseMarkdown('---\n\nJust a line\n').frontmatter).toEqual([])
    expect(parseMarkdown('---\nQuiet words\n---\nMore').body).toContain('Quiet words')
  })

  test('finds a leading heading only', () => {
    expect(parseMarkdown('\n# The **Big** One #\nText').heading).toEqual({
      text: 'The Big One',
      bodyWithout: 'Text',
    })
    expect(parseMarkdown('Text\n# Later').heading).toBeUndefined()
  })

  test.each([
    ['', /empty/],
    ['+++\na = 1\n+++', /TOML/],
    ['{\n"title": "x"\n}', /JSON/],
    ['---\ntitle: x\n\ntext', /never closed/],
    ['---\n- a\n- b\n---\n', /not a list of fields/],
    ['a\u0000b', /text file/],
  ])('refuses %j', (source, message) => {
    expect(failure(() => parseMarkdown(source)).message).toMatch(message)
  })
})

describe('readMarkdownFile', () => {
  test('checks the name and the encoding', async () => {
    await expect(readMarkdownFile(new File(['x'], 'photo.png'))).rejects.toThrow('not a .md file')
    await expect(
      readMarkdownFile(new File([new Uint8Array([0xff, 0xfe, 0x41])], 'a.md')),
    ).rejects.toThrow('UTF-8')
    await expect(readMarkdownFile(new File(['# Hi'], 'A.MD'))).resolves.toMatchObject({
      fileName: 'A.MD',
    })
  })
})
