import {describe, expect, test} from 'vitest'

import type {PortableBlock} from '../types'
import {typeNamed} from './testSchemas'
import {
  findImages,
  fitToSchema,
  isSpan,
  isTextBlock,
  parseBody,
  type Span,
  toPlainText,
} from './toPortableText'

const shapeOf = (type: string) => typeNamed(type).fields.find((field) => field.body)!.body!
const rich = shapeOf('post')
const narrow = shapeOf('article')

const convert = (markdown: string, shape = rich) =>
  fitToSchema(parseBody(markdown).blocks, shape, (src) => ({assetRef: `asset:${src}`}))

function childText(child: Span | PortableBlock, markDefs: PortableBlock[]): string {
  if (!isSpan(child)) return `{${child._type}}`
  const marks = child.marks.map((mark) => {
    const def = markDefs.find(({_key}) => _key === mark)
    return def ? `link:${def.href}` : mark
  })
  return marks.length > 0 ? `<${marks.join(',')}>${child.text}</>` : child.text
}

/** `style/list+level: text<marks>` for text, the type name for anything else. */
function outline(blocks: PortableBlock[]): string[] {
  return blocks.map((block) => {
    if (!isTextBlock(block)) return block._type
    const text = block.children.map((child) => childText(child, block.markDefs)).join('')
    return `${block.style}${block.listItem ? `/${block.listItem}${block.level}` : ''}: ${text}`
  })
}

describe('conversion', () => {
  test('headings, quotes and nested formatting', () => {
    const {blocks, notices} = convert(
      '# One\n\n#### Four\n\n> Quoted\n\n**Bold *both* `code`** ~~gone~~ [a **b**](https://a.b)',
    )
    expect(outline(blocks)).toEqual([
      'h1: One',
      'h4: Four',
      'blockquote: Quoted',
      'normal: <strong>Bold </><strong,em>both</><strong> </><strong,code>code</> <strike-through>gone</> <link:https://a.b>a </><link:https://a.b,strong>b</>',
    ])
    expect(notices).toEqual([])
  })

  test('nested and mixed lists', () => {
    const {blocks} = convert('- One\n  - Two\n    1. Three\n- Four\n\n1. Five')
    expect(outline(blocks)).toEqual([
      'normal/bullet1: One',
      'normal/bullet2: Two',
      'normal/number3: Three',
      'normal/bullet1: Four',
      'normal/number1: Five',
    ])
  })

  test('a second paragraph in a list item stays separate from the first', () => {
    const {blocks} = convert('- First\n\n  Second\n\n  ```js\n  x\n  ```\n- Next')
    expect(outline(blocks)).toEqual([
      'normal/bullet1: First\nSecond',
      'code',
      'normal/bullet1: Next',
    ])
  })

  test('lists inside quotes keep both', () => {
    expect(outline(convert('> Intro\n>\n> - Item\n>\n> > Deeper').blocks)).toEqual([
      'blockquote: Intro',
      'blockquote/bullet1: Item',
      'blockquote: Deeper',
    ])
  })

  test('code, dividers, tables and images use the field’s own types', () => {
    const {blocks, notices} = convert(
      '```ts\nconst a = 1\n```\n\n---\n\n| a | b |\n|--|--|\n| 1 | 2 |\n\n![Alt](x.png "Cap")',
    )
    expect(blocks).toMatchObject([
      {_type: 'code', language: 'ts', code: 'const a = 1'},
      {_type: 'divider'},
      {_type: 'table', rows: [{_type: 'tableRow', cells: ['a', 'b']}, {cells: ['1', '2']}]},
      {
        _type: 'image',
        alt: 'Alt',
        caption: 'Cap',
        asset: {_type: 'reference', _ref: 'asset:x.png'},
      },
    ])
    expect(notices).toEqual([])
  })

  test('images inside a sentence move below it', () => {
    const {blocks, notices} = convert('Before ![dot](d.png) after')
    expect(outline(blocks)).toEqual(['normal: Before  after', 'image'])
    expect(notices[0].message).toMatch(/moved below/)
  })

  test('a narrow field keeps the words and reports what changed', () => {
    const {blocks, notices} = convert(
      '# Title\n\n> Quote\n\n1. *One*\n\n[site](https://a.b)\n\n```\ncode\n```\n\n| a | b |\n|--|--|\n| 1 | 2 |\n\n---\n\n![x](x.png)',
      narrow,
    )
    expect(outline(blocks)).toEqual([
      'h2: Title',
      'normal: Quote',
      'normal/bullet1: One',
      'normal: site (https://a.b)',
      'normal: code',
      'normal: <strong>a | b</>',
      'normal: 1 | 2',
    ])
    const text = notices.map(({level, message}) => `${level}: ${message}`).join('\n')
    for (const part of [
      'H1 headings became H2',
      'Quotes became',
      'List style',
      'Links became',
      'Code blocks',
      'Tables became',
      'Italic',
      'left-out: Divider',
      'left-out: Images',
    ]) {
      expect(text).toContain(part)
    }
  })

  test('unsafe and file links become text', () => {
    const {blocks, notices} = convert(
      '[page](Other%20Page.md) [ok](/about) [mail](mailto:a@example.com)',
    )
    expect(outline(blocks)[0]).toBe(
      'normal: page <link:/about>ok</> <link:mailto:a@example.com>mail</>',
    )
    expect(notices[0].message).toContain('"Other Page.md"')
    expect(
      JSON.stringify(convert('[x](javascript:alert(1)) <a href="javascript:1">y</a>').blocks),
    ).not.toMatch(/"href":"javascript/)
  })

  test('every block and span has a unique key', () => {
    const {blocks} = convert('- a\n- b **c**\n\ntext\n\n| a |\n|--|\n| 1 |')
    const keys = JSON.stringify(blocks).match(/"_key":"[^"]+"/g)!
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('Notion and Obsidian', () => {
  test('wiki links, embeds, highlights and comments', () => {
    const {blocks, notices} = parseBody(
      'See [[Note|this]] and [[Note#Part]]. ==Marked== %%hidden%% `[[raw]]`\n\n![[My photo.png|300]]\n\n![[Other note]]',
    )
    expect(outline(blocks)).toEqual([
      'normal: See this and Note > Part. Marked  <code>[[raw]]</>',
      'image',
      'normal: Other note',
    ])
    expect(decodeURI(String(blocks[1].src))).toBe('My photo.png')
    expect(notices).toHaveLength(4)
    expect(notices[0]).toEqual({level: 'left-out', message: '1 hidden comment in the file.'})
  })

  test('callouts keep their title', () => {
    expect(outline(parseBody('> [!warning]- Take care\n> Hot').blocks)).toEqual([
      'blockquote: <strong>Take care</>',
      'blockquote: Hot',
    ])
    expect(outline(parseBody('> [!NOTE]\n> Hi').blocks)[0]).toBe('blockquote: <strong>Note</>')
    expect(outline(parseBody('<aside>\n💡 Tip **one**\n\n</aside>').blocks)).toEqual([
      'blockquote: 💡 Tip <strong>one</>',
    ])
  })

  test('footnotes move to the end', () => {
    expect(outline(parseBody('A[^1] b.\n\n[^1]: The note.\n\nLast').blocks)).toEqual([
      'normal: A[1] b.',
      'normal: Last',
      'normal: [1] The note.',
    ])
  })

  test('code is never rewritten', () => {
    const code = '[[link]] ==b== <!-- c --> %%d%%'
    expect(parseBody(`\`\`\`\n${code}\n\`\`\``).blocks[0].code).toBe(code)
    expect(toPlainText(parseBody(`\`${code}\``).blocks)).toBe(code)
  })

  test('HTML images and line breaks', () => {
    const {blocks} = parseBody('One<br>two <u>three</u>\n\n<img src="a b.png" alt="Alt">')
    expect(outline(blocks)).toEqual(['normal: One\ntwo three', 'image'])
    expect(blocks[1].alt).toBe('Alt')
  })
})

test('lists each image once', () => {
  const {blocks} = parseBody(
    '![a](1.png) text ![b](2.png)\n\n![a](1.png)\n\n| ![c](3.png) |\n|--|\n| x |',
  )
  expect(findImages(blocks).map(({src, uses}) => [src, uses])).toEqual([
    ['1.png', 2],
    ['2.png', 1],
    ['3.png', 1],
  ])
})
