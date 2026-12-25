import {markdownToPortableText} from '@portabletext/markdown'

import type {BodyShape, ImageMember, ImportNotice, PortableBlock} from '../types'
import {normalizeMarkdown} from './normalizeMarkdown'

export interface Span {
  _type: 'span'
  _key: string
  text: string
  marks: string[]
}

export interface TextBlock extends PortableBlock {
  style: string
  children: (Span | PortableBlock)[]
  markDefs: PortableBlock[]
  listItem?: string
  level?: number
  checked?: boolean
}

export interface ParsedBody {
  /** Every element of the file, before it is fitted to a schema field. */
  blocks: PortableBlock[]
  notices: ImportNotice[]
}

export function createKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function isTextBlock(block: PortableBlock): block is TextBlock {
  return Array.isArray(block.children)
}

export function isSpan(child: Span | PortableBlock): child is Span {
  return child._type === 'span'
}

type ListBlock = PortableBlock & {
  kind: string
  items: {checked?: boolean; content: PortableBlock[]}[]
}

/** The library hands lists and quotes over as trees. Portable Text wants them flat. */
function flatten(blocks: PortableBlock[], level = 0): PortableBlock[] {
  return blocks.flatMap((block): PortableBlock[] => {
    if (block._type === 'list') return flattenList(block as ListBlock, level + 1)
    if (block._type === 'blockquote') {
      return flatten(block.content as PortableBlock[], level).map((inner) =>
        isTextBlock(inner) && inner.style === 'normal' ? {...inner, style: 'blockquote'} : inner,
      )
    }
    return [block]
  })
}

function flattenList(list: ListBlock, level: number): PortableBlock[] {
  return list.items.flatMap((item) => {
    const listItem = list.kind === 'task' && item.checked === undefined ? 'bullet' : list.kind
    const result: PortableBlock[] = []
    let open: TextBlock | null = null

    for (const block of item.content) {
      if (isTextBlock(block) && block.style === 'normal' && !block.listItem) {
        if (open) {
          // A second paragraph in the same item. A line break keeps both in one bullet.
          open.children.push(
            {_type: 'span', _key: createKey(), text: '\n', marks: []},
            ...block.children,
          )
          open.markDefs.push(...block.markDefs)
        } else {
          open = {
            ...block,
            children: [...block.children],
            markDefs: [...block.markDefs],
            listItem,
            level,
            ...(item.checked === undefined ? {} : {checked: item.checked}),
          }
          result.push(open)
        }
      } else {
        open = null
        result.push(...flatten([block], level))
      }
    }
    return result
  })
}

/** Reads a markdown body into Portable Text that keeps everything the file contains. */
export function parseBody(markdown: string): ParsedBody {
  const {markdown: normalized, leftOut, changed} = normalizeMarkdown(markdown)
  const blocks = markdownToPortableText(normalized, {
    keyGenerator: createKey,
    html: {inline: 'text'},
    types: {
      list: ({value}) => ({_type: 'list', _key: createKey(), ...value}),
      blockquote: ({value}) => ({_type: 'blockquote', _key: createKey(), ...value}),
      callout: ({value}) => ({_type: 'blockquote', _key: createKey(), content: value.content}),
      table: ({value}) => ({_type: 'table', _key: createKey(), ...value}),
    },
  }) as unknown as PortableBlock[]

  return {
    blocks: flatten(blocks),
    notices: [
      ...leftOut.map((message): ImportNotice => ({level: 'left-out', message})),
      ...changed.map((message): ImportNotice => ({level: 'changed', message})),
    ],
  }
}

interface TableRow {
  cells: {value: PortableBlock[]}[]
}

export function tableRows(block: PortableBlock): PortableBlock[][][] {
  return ((block.rows as TableRow[]) ?? []).map((row) => row.cells.map((cell) => cell.value))
}

export interface FoundImage {
  src: string
  alt?: string
  uses: number
}

/** Lists every image in the body once, with how often it is used. */
export function findImages(blocks: PortableBlock[]): FoundImage[] {
  const found = new Map<string, FoundImage>()
  const visit = (block: PortableBlock): void => {
    if (block._type === 'image' && typeof block.src === 'string') {
      const existing = found.get(block.src)
      if (existing) existing.uses++
      else found.set(block.src, {src: block.src, alt: (block.alt as string) || undefined, uses: 1})
    } else if (block._type === 'table') {
      tableRows(block).flat(2).forEach(visit)
    } else if (isTextBlock(block)) {
      block.children.forEach((child) => {
        if (!isSpan(child)) visit(child)
      })
    }
  }
  blocks.forEach(visit)
  return Array.from(found.values())
}

function blockText(block: PortableBlock): string {
  if (isTextBlock(block)) {
    return block.children.map((child) => (isSpan(child) ? child.text : '')).join('')
  }
  if (block._type === 'code') return String(block.code ?? '')
  if (block._type === 'html') return htmlText(String(block.html ?? ''))
  if (block._type === 'table') {
    return tableRows(block)
      .map((row) => row.map((cell) => cell.map(blockText).join(' ')).join(' | '))
      .join('\n')
  }
  return ''
}

/** The body as plain text, for string fields. */
export function toPlainText(blocks: PortableBlock[]): string {
  return blocks
    .map((block) => blockText(block).trim())
    .filter(Boolean)
    .join('\n\n')
}

function htmlText(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(p|div|li|h\d|tr|summary)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

/** The image to use for a source in the file, or null when it is left out. */
export type ImageLookup = (src: string) => {assetRef: string} | null

const MARK_NAMES: Record<string, string[]> = {
  strong: ['strong', 'bold'],
  em: ['em', 'italic', 'emphasis'],
  code: ['code', 'inlineCode'],
  'strike-through': ['strike-through', 'strike', 'strikethrough', 'strikeThrough'],
}

const MARK_LABELS: Record<string, string> = {
  strong: 'Bold',
  em: 'Italic',
  code: 'Inline code',
  'strike-through': 'Strikethrough',
}

const SAFE_LINK = /^(https?:|mailto:|tel:|\/|#)/i

export interface FittedBody {
  blocks: PortableBlock[]
  notices: ImportNotice[]
}

/** Rewrites parsed content so it only uses what the schema field accepts, noting every change. */
export function fitToSchema(
  parsed: PortableBlock[],
  shape: BodyShape,
  lookupImage: ImageLookup,
): FittedBody {
  const notices = new Map<string, {notice: ImportNotice; count: number}>()
  const note = (level: ImportNotice['level'], message: string): void => {
    const existing = notices.get(message)
    if (existing) existing.count++
    else notices.set(message, {notice: {level, message}, count: 1})
  }

  const normal = shape.styles.includes('normal') ? 'normal' : shape.styles[0]
  const decorator = (mark: string) =>
    (MARK_NAMES[mark] ?? [mark]).find((name) => shape.decorators.includes(name))
  const bold = decorator('strong')
  const span = (text: string, marks: string[] = []): Span => ({
    _type: 'span',
    _key: createKey(),
    text,
    marks,
  })
  const paragraph = (children: Span[], style = normal): TextBlock => ({
    _type: shape.blockName,
    _key: createKey(),
    style,
    markDefs: [],
    children,
  })

  const fitStyle = (style: string): {style: string; bold: boolean} => {
    if (shape.styles.includes(style)) return {style, bold: false}
    const level = /^h([1-6])$/.exec(style)
    if (level) {
      const wanted = Number(level[1])
      const nearest = shape.styles
        .filter((name) => /^h[1-6]$/.test(name))
        .sort((a, b) => Math.abs(Number(a[1]) - wanted) - Math.abs(Number(b[1]) - wanted))[0]
      note(
        'changed',
        nearest
          ? `H${wanted} headings became H${nearest[1]}, because the field has no H${wanted}.`
          : 'Headings became bold text, because the field has no heading styles.',
      )
      return nearest ? {style: nearest, bold: false} : {style: normal, bold: true}
    }
    if (style === 'blockquote') {
      note('changed', 'Quotes became normal text, because the field has no quote style.')
    }
    return {style: normal, bold: false}
  }

  const fitImage = (block: PortableBlock, member: ImageMember): PortableBlock | null => {
    const image = lookupImage(String(block.src))
    if (!image) return null
    return {
      _type: member.name,
      _key: createKey(),
      asset: {_type: 'reference', _ref: image.assetRef},
      ...(member.altField && block.alt ? {[member.altField]: block.alt} : {}),
      ...(member.captionField && block.title ? {[member.captionField]: block.title} : {}),
    }
  }

  const blockImage = (block: PortableBlock): PortableBlock[] => {
    if (!shape.image) {
      note('left-out', 'Images in the body, because the field does not accept images.')
      return []
    }
    const image = fitImage(block, shape.image)
    if (image && block.alt && !shape.image.altField) {
      note('left-out', 'Image alt text, because images in this field have no alt text field.')
    }
    return image ? [image] : []
  }

  const fitText = (block: TextBlock): PortableBlock[] => {
    const {style, bold: makeBold} = fitStyle(block.style)
    const result: TextBlock = {
      _type: shape.blockName,
      _key: block._key,
      style,
      markDefs: [],
      children: [],
    }
    const hoisted: PortableBlock[] = []
    const linkText = new Map<string, string>()

    for (const def of block.markDefs) {
      const href = String(def.href ?? '')
      if (!SAFE_LINK.test(href)) {
        linkText.set(def._key, '')
        note(
          'changed',
          `The link to "${readable(href)}" became plain text, because it is not a web address.`,
        )
      } else if (shape.link) {
        const {name, hrefField, titleField} = shape.link
        result.markDefs.push({
          _type: name,
          _key: def._key,
          [hrefField]: href,
          ...(titleField && def.title ? {[titleField]: def.title} : {}),
        })
      } else {
        linkText.set(def._key, ` (${href})`)
        note(
          'changed',
          'Links became text with the address after it, because the field has no links.',
        )
      }
    }

    block.children.forEach((child, index) => {
      if (!isSpan(child)) {
        if (child._type !== 'image') return
        const inline = shape.inlineImage && fitImage(child, shape.inlineImage)
        if (inline) result.children.push(inline)
        else if (!shape.inlineImage) {
          const images = blockImage(child)
          if (images.length > 0) {
            hoisted.push(...images)
            note('changed', 'Images in the middle of a sentence moved below their paragraph.')
          }
        }
        return
      }
      const marks: string[] = []
      let suffix = ''
      for (const mark of child.marks) {
        if (result.markDefs.some((def) => def._key === mark)) marks.push(mark)
        else if (linkText.has(mark)) {
          const next = block.children[index + 1]
          const continues = next && isSpan(next) && next.marks.includes(mark)
          if (!continues) suffix = linkText.get(mark) as string
        } else {
          const name = decorator(mark)
          if (name) marks.push(name)
          else {
            const label = MARK_LABELS[mark] ?? mark
            note('changed', `${label} formatting was removed, because the field does not have it.`)
          }
        }
      }
      if (makeBold && bold && !marks.includes(bold)) marks.unshift(bold)
      result.children.push({...child, text: child.text + suffix, marks})
    })

    if (block.listItem) {
      const {listItem, checked} = block
      const level = block.level ?? 1
      if (shape.lists.includes(listItem)) {
        Object.assign(result, {listItem, level}, checked === undefined ? {} : {checked})
      } else {
        const isTask = listItem === 'task'
        const fallback = shape.lists.includes('bullet') ? 'bullet' : shape.lists[0]
        const box = checked ? '☑ ' : '☐ '
        if (isTask) {
          note(
            'changed',
            'Checkboxes became ☑ and ☐ characters, because the field has no task lists.',
          )
        }
        if (fallback) {
          Object.assign(result, {listItem: fallback, level})
          if (isTask) result.children.unshift(span(box))
          else
            note(
              'changed',
              'List style changed, because the field does not have that kind of list.',
            )
        } else {
          result.children.unshift(span(`${'  '.repeat(level - 1)}${isTask ? box : '• '}`))
          note('changed', 'Lists became paragraphs with bullets, because the field has no lists.')
        }
      }
    }

    const hasContent = result.children.some((child) => !isSpan(child) || child.text.trim() !== '')
    return hasContent ? [result, ...hoisted] : hoisted
  }

  const fitTable = (block: PortableBlock): PortableBlock[] => {
    const rows = tableRows(block)
    const images = rows
      .flat(2)
      .flatMap((part) => (isTextBlock(part) ? part.children : [part]))
      .filter((part): part is PortableBlock => part._type === 'image')
      .flatMap(blockImage)
    if (images.length > 0) note('changed', 'Images inside a table moved below the table.')
    const cells = rows.map((row) =>
      row.map((cell) =>
        cell
          .map((part) => blockText(part).trim())
          .filter(Boolean)
          .join(' '),
      ),
    )
    const formatted = rows
      .flat(2)
      .some((cell) => isTextBlock(cell) && cell.children.some((c) => isSpan(c) && c.marks.length))
    if (formatted) {
      note('changed', 'Text formatting and links inside tables were removed. The text was kept.')
    }
    if (shape.table) {
      const {name, rowName} = shape.table
      return [
        {
          _type: name,
          _key: createKey(),
          rows: cells.map((row) => ({_type: rowName, _key: createKey(), cells: row})),
        },
        ...images,
      ]
    }
    note('changed', 'Tables became one paragraph per row, because the field has no table type.')
    return [
      ...cells.map((row, index) =>
        paragraph([span(row.join(' | '), index === 0 && block.headerRows && bold ? [bold] : [])]),
      ),
      ...images,
    ]
  }

  const blocks = parsed.flatMap((block): PortableBlock[] => {
    if (isTextBlock(block)) return fitText(block)
    switch (block._type) {
      case 'image':
        return blockImage(block)
      case 'code': {
        const code = String(block.code ?? '')
        const language = block.language ? String(block.language) : undefined
        if (shape.code) {
          const {name, codeField, languageField} = shape.code
          return [
            {
              _type: name,
              _key: createKey(),
              [codeField]: code,
              ...(languageField && language ? {[languageField]: language} : {}),
            },
          ]
        }
        const mark = decorator('code')
        note(
          'changed',
          mark
            ? 'Code blocks became paragraphs in code style, because the field has no code block type.'
            : 'Code blocks became normal text, because the field has no code block type.',
        )
        return [paragraph([span(code, mark ? [mark] : [])])]
      }
      case 'table':
        return fitTable(block)
      case 'horizontal-rule':
        if (shape.divider) return [{_type: shape.divider, _key: createKey()}]
        note('left-out', 'Divider lines, because the field has no divider type.')
        return []
      case 'html': {
        const text = htmlText(String(block.html ?? ''))
        if (!text) {
          note('left-out', 'HTML with no text in it, such as an embed or script.')
          return []
        }
        note('changed', 'HTML blocks became plain text.')
        return [paragraph([span(text)])]
      }
      default:
        note('left-out', `Content of type "${block._type}".`)
        return []
    }
  })

  return {
    blocks,
    notices: Array.from(notices.values(), ({notice, count}) =>
      count > 1 ? {...notice, message: `${notice.message} (${count} times)`} : notice,
    ),
  }
}

function readable(href: string): string {
  let text = href
  try {
    text = decodeURI(href)
  } catch {
    // Keep the address as typed.
  }
  return text.length > 60 ? `${text.slice(0, 57)}...` : text
}
