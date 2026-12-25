import matter from 'gray-matter'

import type {FrontmatterEntry, ParsedMarkdown} from '../types'

export const MAX_FILE_BYTES = 5 * 1024 * 1024

/** An error whose message is written for the editor and can be shown as it is. */
export class MarkdownFileError extends Error {
  detail?: string
  constructor(message: string, detail?: string) {
    super(message)
    this.name = 'MarkdownFileError'
    this.detail = detail
  }
}

const OPEN = /^---[ \t]*\n/
const CLOSE = /^(?:---|\.\.\.)[ \t]*$/m

function splitFrontmatter(source: string): {yaml: string | null; body: string} {
  if (!OPEN.test(source)) return {yaml: null, body: source}
  const start = source.indexOf('\n') + 1
  const rest = source.slice(start)
  const close = CLOSE.exec(rest)

  if (!close) {
    // A file can also start with a divider. It is only frontmatter if a `key:` follows.
    if (/^\s*[\w"'][^\n:]*:(\s|$)/.test(rest)) {
      throw new MarkdownFileError(
        'The frontmatter is never closed.',
        'The file opens with --- but there is no second --- line after the fields. Add one, then try again.',
      )
    }
    return {yaml: null, body: source}
  }

  const yaml = rest.slice(0, close.index)
  const body = rest.slice(close.index + close[0].length).replace(/^\n/, '')
  // `---` twice around ordinary prose is a pair of dividers, not frontmatter.
  if (yaml.trim() && !/^\s*(#|["']?[^\s#][^\n]*:(\s|$)|[{[-])/m.test(yaml)) {
    return {yaml: null, body: source}
  }
  return {yaml, body}
}

function plainText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map(plainText).filter(Boolean).join(', ')
  if (value instanceof Date) return value.toISOString().replace(/T00:00:00\.000Z$/, '')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/**
 * gray-matter keeps a Buffer copy of its input, and browsers have no Buffer. The stand-in exists
 * only while this synchronous call runs, so nothing else on the page can see it.
 */
function loadYaml(yaml: string): unknown {
  const scope = globalThis as {Buffer?: unknown}
  const needsBuffer = typeof scope.Buffer === 'undefined'
  if (needsBuffer) scope.Buffer = {from: (input: string) => input}
  try {
    // Passing options also turns off gray-matter's cache, which hides errors on a second read.
    return matter(`---\n${yaml}\n---\n`, {language: 'yaml'}).data
  } finally {
    if (needsBuffer) delete scope.Buffer
  }
}

/** `key: value` lines as typed. YAML turns `1.10` into 1.1 and `2024-02-30` into March 1. */
function typedScalars(yaml: string): Map<string, string> {
  const typed = new Map<string, string>()
  for (const line of yaml.split('\n')) {
    const match = /^(["']?)([^\s"'#-][^"':]*)\1[ \t]*:[ \t]+(\S.*)$/.exec(line)
    if (match) typed.set(match[2].trim(), match[3].replace(/\s+#.*$/, '').trim())
  }
  return typed
}

interface YamlError {
  reason?: string
  message?: string
  mark?: {line: number; buffer?: string}
}

function parseFrontmatter(yaml: string): FrontmatterEntry[] {
  if (yaml.trim() === '') return []

  let data: unknown
  try {
    data = loadYaml(yaml)
  } catch (cause) {
    const {reason, message, mark} = cause as YamlError
    const lines = yaml.split('\n')
    // gray-matter keeps the line break after the opening ---, so its zero-based line 1 is the first
    // field, which is line 2 of the file. An unclosed quote is only noticed at the end of the
    // block, so point at the line that opened it.
    const unclosed = /unexpected end of the stream/.test(reason ?? '')
      ? lines.findIndex((text) => (text.match(/(?<!\\)"/g) ?? []).length % 2 === 1)
      : -1
    const reported = mark ? mark.line - 1 : -1
    const index = unclosed >= 0 ? unclosed : reported
    const excerpt = lines[index]?.trim()
    throw new MarkdownFileError(
      `The frontmatter has a mistake${excerpt ? ` on line ${index + 2}` : ''}.`,
      [
        unclosed >= 0
          ? 'A quote mark is opened but never closed.'
          : (reason ?? message ?? String(cause)),
        excerpt,
      ]
        .filter(Boolean)
        .join('\n'),
    )
  }

  if (data === null || data === undefined) return []
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw new MarkdownFileError(
      'The frontmatter is not a list of fields.',
      'Each line between the --- marks should look like "title: My post".',
    )
  }

  const typed = typedScalars(yaml)
  return Object.entries(data).map(([key, parsed]) => {
    const asTyped = typed.get(key)
    if (isObsidianLink(parsed)) {
      const value = `[[${parsed[0][0]}]]`
      return {key, value, text: value}
    }
    // Dates are read later from what was typed, so an impossible date is caught, not shifted.
    if (parsed instanceof Date) {
      const value = asTyped ?? plainText(parsed)
      return {key, value, text: value}
    }
    if (typeof parsed === 'number') return {key, value: parsed, text: asTyped ?? String(parsed)}
    return {key, value: parsed, text: plainText(parsed)}
  })
}

/** Unquoted `cover: [[photo.png]]` is valid YAML for a list inside a list. Obsidian means a link. */
function isObsidianLink(value: unknown): value is [[string]] {
  return (
    Array.isArray(value) &&
    value.length === 1 &&
    Array.isArray(value[0]) &&
    value[0].length === 1 &&
    typeof value[0][0] === 'string'
  )
}

function findHeading(body: string): ParsedMarkdown['heading'] {
  const match = /^\s*#[ \t]+(.+?)[ \t]*#*[ \t]*(?:\n|$)/.exec(body)
  if (!match) return undefined
  const text = match[1]
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`|\*)/g, '')
    .trim()
  return text ? {text, bodyWithout: body.slice(match[0].length)} : undefined
}

/** Notion writes page properties as plain `Name: value` lines under the title. */
function hasNotionProperties(body: string): boolean {
  const lines = body.trimStart().split('\n')
  if (!lines[0]?.startsWith('# ')) return false
  const next = lines.slice(1).findIndex((line) => line.trim() !== '') + 1
  if (next === 0) return false
  return /^(created|created time|last edited time|status|tags|date|author|owner|published|category|type|url|slug)[^:\n]{0,20}: \S/i.test(
    lines[next],
  )
}

/** Splits a markdown file into frontmatter and body. Throws `MarkdownFileError` when it can't. */
export function parseMarkdown(raw: string, fileName = 'untitled.md'): ParsedMarkdown {
  const source = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')

  if (source.trim() === '') {
    throw new MarkdownFileError('This file is empty.', 'There is nothing in it to import.')
  }
  if (source.includes('\u0000')) {
    throw new MarkdownFileError(
      'This does not look like a text file.',
      'It may be another kind of file renamed to .md. Export it as markdown and try again.',
    )
  }
  if (/^\+\+\+[ \t]*\n/.test(source)) {
    throw new MarkdownFileError(
      'This file uses TOML frontmatter (+++).',
      'Only YAML frontmatter, between --- lines, is supported for now.',
    )
  }
  if (/^(---json|;;;)[ \t]*\n/.test(source) || /^\{\s*\n?\s*"[^"\n]+"\s*:/.test(source)) {
    throw new MarkdownFileError(
      'This file uses JSON frontmatter.',
      'Only YAML frontmatter, between --- lines, is supported for now.',
    )
  }

  const {yaml, body} = splitFrontmatter(source)
  const frontmatter = yaml === null ? [] : parseFrontmatter(yaml)
  const notices: string[] = []

  if (yaml === null && hasNotionProperties(body)) {
    notices.push(
      'Notion page properties are written as plain text, not frontmatter, so they stay in the body. You can remove them in the editor.',
    )
  }
  if (frontmatter.length === 0 && body.trim() === '') {
    throw new MarkdownFileError('This file is empty.', 'It has no fields and no body text.')
  }

  return {fileName, frontmatter, body, heading: findHeading(body), notices}
}

/** Reads a dropped or picked file, checking it is a markdown text file first. */
export async function readMarkdownFile(file: File): Promise<ParsedMarkdown> {
  if (!/\.md$/i.test(file.name)) {
    throw new MarkdownFileError(
      `${file.name} is not a .md file.`,
      'Export the page as Markdown from Notion, or copy the .md file from your Obsidian vault.',
    )
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new MarkdownFileError(
      'This file is too large.',
      'Markdown files up to 5 MB can be imported. Large images should be linked, not embedded.',
    )
  }
  const bytes = await file.arrayBuffer()
  let text: string
  try {
    text = new TextDecoder('utf-8', {fatal: true}).decode(bytes)
  } catch {
    throw new MarkdownFileError(
      'This file is not saved as UTF-8 text.',
      'Open it in a text editor, save it with UTF-8 encoding, and try again.',
    )
  }
  return parseMarkdown(text, file.name)
}
