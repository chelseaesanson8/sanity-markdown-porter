/**
 * Notion and Obsidian both write things that are not standard markdown. This rewrites them into
 * standard markdown before conversion, and reports anything that changes along the way.
 */

const CODE = '(`+)[\\s\\S]*?[^`]\\1(?!`)'
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|svg|avif|bmp|tiff?|heic)$/i

/** Replaces matches of `pattern`, leaving inline code alone. */
function outsideCode(
  text: string,
  pattern: RegExp,
  replace: (...groups: (string | undefined)[]) => string,
): string {
  const combined = new RegExp(`${CODE}|${pattern.source}`, pattern.flags)
  return text.replace(combined, (...args) => {
    const [match, tick, ...groups] = args as (string | undefined)[]
    return tick ? (match as string) : replace(match, ...groups)
  })
}

function escapeText(text: string): string {
  return text.replace(/([\\`*_[\]<>~])/g, '\\$1')
}

/** Splits into fenced code, which is never touched, and everything else. */
function splitFences(markdown: string): {code: boolean; text: string}[] {
  const parts: {code: boolean; lines: string[]}[] = [{code: false, lines: []}]
  let fence: string | null = null
  for (const line of markdown.split('\n')) {
    const marker = /^[\s>]*(?:[-*+][ \t]+|\d+[.)][ \t]+)?(`{3,}|~{3,})(.*)$/.exec(line)
    const current = parts[parts.length - 1]
    if (fence) {
      current.lines.push(line)
      const closes =
        marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()
      if (closes) {
        fence = null
        parts.push({code: false, lines: []})
      }
    } else if (marker && !(marker[1][0] === '`' && marker[2].includes('`'))) {
      fence = marker[1]
      parts.push({code: true, lines: [line]})
    } else {
      current.lines.push(line)
    }
  }
  return parts
    .filter((part) => part.lines.length > 0)
    .map(({code, lines}) => ({code, text: lines.join('\n')}))
}

function attribute(tag: string, name: string): string {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : ''
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

export interface NormalizedMarkdown {
  markdown: string
  /** Content removed on purpose, such as comments. */
  leftOut: string[]
  /** Content kept in a different form. */
  changed: string[]
}

export function normalizeMarkdown(source: string): NormalizedMarkdown {
  const counts = {comments: 0, wikiLinks: 0, embeds: 0, highlights: 0, tags: 0, footnotes: 0}
  const footnotes: string[] = []

  const rewrite = (input: string): string => {
    let text = outsideCode(input, /<!--[\s\S]*?-->|%%[\s\S]*?%%/g, () => {
      counts.comments++
      return ''
    })

    // Notion callouts are exported as <aside> blocks.
    text = outsideCode(text, /<aside>\s*([\s\S]*?)\s*<\/aside>/gi, (_, inner = '') => {
      const lines = inner.split('\n').map((line) => (line.trim() ? `> ${line.trim()}` : '>'))
      return `\n${lines.join('\n')}\n`
    })

    // Obsidian and GitHub callouts: keep the title, or the type when there is no title.
    text = text.replace(
      /^((?:[ \t]*>)+[ \t]*)\[!([\w-]+)(?:\|[^\]]*)?\][+-]?[ \t]*(.*)$/gm,
      (_, prefix: string, type: string, title: string) => {
        const label = title.trim() || type.charAt(0).toUpperCase() + type.slice(1).toLowerCase()
        return `${prefix}**${label.replace(/\*\*/g, '')}**\n${prefix.trimEnd()}`
      },
    )

    text = text.replace(
      /^\[\^([^\]\s]+)\]:[ \t]*(.*(?:\n[ \t]{2,}\S.*)*)\n?/gm,
      (_, label: string, note: string) => {
        footnotes.push(`\\[${escapeText(label)}\\] ${note.replace(/\n\s+/g, ' ').trim()}`)
        return ''
      },
    )
    text = outsideCode(text, /\[\^([^\]\s]+)\]/g, (_, label = '') => {
      counts.footnotes++
      return `\\[${escapeText(label)}\\]`
    })

    text = outsideCode(
      text,
      /(!?)\[\[([^\]|\n]+)(?:\\?\|([^\]\n]*))?\]\]/g,
      (_, bang, target = '', alias) => {
        const name = target.trim()
        if (bang && IMAGE_FILE.test(name)) {
          const alt = alias && !/^\d+(x\d+)?$/.test(alias.trim()) ? alias.trim() : ''
          return `![${escapeText(alt)}](<${name}>)`
        }
        if (bang) counts.embeds++
        else counts.wikiLinks++
        return escapeText(alias?.trim() || name.replace(/^#+/, '').replace(/#\^?/g, ' > '))
      },
    )

    text = outsideCode(text, /<img\b[^>]*>/gi, (tag = '') => {
      const src = attribute(tag, 'src')
      return src ? `![${escapeText(attribute(tag, 'alt'))}](<${src}>)` : ''
    })
    // Obsidian image sizes, and file names with spaces that standard markdown would not read.
    text = outsideCode(text, /!\[([^\]\n]*)\|\d+(?:x\d+)?\]/g, (_, alt = '') => `![${alt}]`)
    text = outsideCode(
      text,
      /!\[([^\]\n]*)\]\((?!<)([^()\n"]*[ ][^()\n"]*\.(?:png|jpe?g|gif|webp|svg|avif))\)/gi,
      (_, alt = '', src = '') => `![${alt}](<${src.trim()}>)`,
    )

    text = outsideCode(text, /==(?=\S)([^=\n]*?[^\s=])==/g, (_, inner = '') => {
      counts.highlights++
      return inner
    })

    text = text
      .split('\n')
      .map((line) => {
        const inTable = /^\s*\|/.test(line)
        return outsideCode(line, /<br\s*\/?>/gi, () => (inTable ? ' ' : '  \n'))
      })
      .join('\n')
    return outsideCode(
      text,
      /<\/?(?:u|ins|span|font|mark|small|big|sub|sup|kbd|center)(?:\s[^>]*)?>/gi,
      (tag = '') => {
        if (!tag.startsWith('</')) counts.tags++
        return ''
      },
    )
  }

  let markdown = splitFences(source)
    .map((part) => (part.code ? part.text : rewrite(part.text)))
    .join('\n')
  if (footnotes.length > 0) markdown = `${markdown.trimEnd()}\n\n${footnotes.join('\n\n')}\n`

  const leftOut: string[] = []
  const changed: string[] = []
  if (counts.comments) leftOut.push(`${plural(counts.comments, 'hidden comment')} in the file.`)
  if (counts.wikiLinks) {
    changed.push(
      `${plural(counts.wikiLinks, 'link')} to other notes became plain text, because the notes are not in Sanity.`,
    )
  }
  if (counts.embeds) {
    changed.push(
      `${plural(counts.embeds, 'embedded note')} became plain text with the name of the note.`,
    )
  }
  if (counts.highlights) {
    changed.push(`${plural(counts.highlights, 'highlight')} became normal text.`)
  }
  if (counts.tags) {
    changed.push(`${plural(counts.tags, 'HTML formatting tag')} removed. The text inside was kept.`)
  }
  if (footnotes.length > 0) {
    changed.push(`${plural(footnotes.length, 'footnote')} moved to the end of the body.`)
  }
  return {markdown, leftOut, changed}
}
