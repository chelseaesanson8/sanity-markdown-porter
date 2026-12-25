import type {FieldInfo, ListOption} from '../types'
import {parseDate} from './parseDate'
import {slugify} from './slugify'

/** Finds the document for a name, such as a category called "Design". Undefined while loading. */
export type ReferenceLookup = (types: string[], name: string) => string | null | undefined

export interface Coerced {
  /** Undefined means nothing will be written. */
  value?: unknown
  /** Set when the editor should look at the row. */
  problem?: string
}

interface CoerceOptions {
  lookupReference: ReferenceLookup
  createKey: () => string
}

/** Splits `a, b` or `#a #b` into items. */
export function splitList(text: string): string[] {
  let parts = [text]
  if (/[,;\n]/.test(text)) parts = text.split(/[,;\n]/)
  else if (/^\s*#\S+(\s+#\S+)*\s*$/.test(text)) parts = text.trim().split(/\s+/)
  return Array.from(new Set(parts.map(cleanItem).filter(Boolean)))
}

function cleanItem(text: string): string {
  return stripWikiLink(text.trim().replace(/^(["'])(.*)\1$/, '$2'))
    .replace(/^#(?=\S)/, '')
    .trim()
}

export function stripWikiLink(text: string): string {
  const match = /^!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/.exec(text.trim())
  return match ? (match[2] ?? match[1]).trim() : text
}

function pickOption(list: ListOption[], text: string): ListOption | undefined {
  const wanted = text.trim().toLowerCase()
  return (
    list.find((item) => String(item.value).toLowerCase() === wanted) ??
    list.find((item) => item.title.toLowerCase() === wanted) ??
    list.find((item) => slugify(item.title) === slugify(text) && slugify(text) !== '')
  )
}

function choices(list: ListOption[]): string {
  const titles = list.slice(0, 6).map((item) => item.title)
  return titles.join(', ') + (list.length > titles.length ? ', …' : '')
}

function names(items: string[]): string {
  return items.map((item) => `"${item}"`).join(', ')
}

function coerceArray(text: string, field: FieldInfo, options: CoerceOptions): Coerced {
  const items = splitList(text)
  const {item} = field
  if (!item || items.length === 0) return {}

  if (item.kind === 'reference') {
    const types = field.referenceTo ?? []
    const found = items.map((name) => ({name, id: options.lookupReference(types, name)}))
    const missing = found.filter(({id}) => id === null).map(({name}) => name)
    const ids = Array.from(new Set(found.flatMap(({id}) => id ?? [])))
    return {
      value:
        ids.length > 0
          ? ids.map((id) => ({
              _type: item.typeName,
              _key: options.createKey(),
              _ref: id,
              ...(field.weakReference ? {_weak: true} : {}),
            }))
          : undefined,
      problem:
        missing.length > 0
          ? `Not found in Sanity, so not linked: ${names(missing)}. Create ${missing.length === 1 ? 'it' : 'them'} first, or fix the spelling.`
          : undefined,
    }
  }

  if (item.kind === 'number') {
    const bad = items.filter((entry) => !Number.isFinite(Number(entry)))
    const numbers = items.map(Number).filter(Number.isFinite)
    return {
      value: numbers.length > 0 ? numbers : undefined,
      problem: bad.length > 0 ? `Not numbers, so left out: ${names(bad)}.` : undefined,
    }
  }

  const {list} = item
  if (!list) return {value: items}
  const picked = items.map((entry) => ({entry, option: pickOption(list, entry)}))
  const bad = picked.filter(({option}) => !option).map(({entry}) => entry)
  const good = picked.flatMap(({option}) => (option ? [option.value] : []))
  return {
    value: good.length > 0 ? good : undefined,
    problem:
      bad.length > 0 ? `Not allowed here: ${names(bad)}. Choose from ${choices(list)}.` : undefined,
  }
}

function coerceSlug(text: string, field: FieldInfo): Coerced {
  // A permalink such as /blog/2026/my-post/ ends with the slug.
  const path = text.replace(/^https?:\/\/[^/]+/i, '')
  const last = path.split('/').filter(Boolean).pop() ?? ''
  const slug = slugify(last, field.slugMaxLength)
  return slug
    ? {value: {_type: 'slug', current: slug}}
    : {problem: 'A slug needs at least one letter or number.'}
}

function coerceUrl(text: string): Coerced {
  try {
    const {protocol} = new URL(text)
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(protocol)) return {value: text}
  } catch {
    // Falls through to the message.
  }
  return {problem: `"${text}" is not a full web address, such as https://example.com.`}
}

/** The name a single link is looked up by. Not split, since names can have commas: "Vale, Robin". */
export const referenceName = (text: string): string => cleanItem(text)

function coerceReference(text: string, field: FieldInfo, options: CoerceOptions): Coerced {
  const name = referenceName(text)
  const id = options.lookupReference(field.referenceTo ?? [], name)
  if (id === undefined) return {}
  if (id === null) {
    return {
      problem: `"${name}" was not found in Sanity, so it is not linked. Create it first, or fix the spelling.`,
    }
  }
  return {value: {_type: 'reference', _ref: id, ...(field.weakReference ? {_weak: true} : {})}}
}

/** Turns the text in a mapping row into the value a field expects, or says what is wrong. */
export function coerceValue(input: string, field: FieldInfo, options: CoerceOptions): Coerced {
  const text = input.trim()
  if (text === '') return {}

  switch (field.kind) {
    case 'string':
    case 'text': {
      const value = stripWikiLink(text)
      if (!field.list)
        return {value: field.kind === 'string' ? value.replace(/\s*\n\s*/g, ' ') : value}
      const option = pickOption(field.list, value)
      return option
        ? {value: option.value}
        : {problem: `"${value}" is not one of the choices: ${choices(field.list)}.`}
    }
    case 'slug':
      return coerceSlug(text, field)
    case 'number': {
      const value = Number(text)
      if (!Number.isFinite(value)) return {problem: `"${text}" is not a number.`}
      if (field.list && !field.list.some((item) => item.value === value)) {
        return {problem: `${text} is not one of the choices: ${choices(field.list)}.`}
      }
      return {value}
    }
    case 'boolean':
      if (/^(true|yes|on)$/i.test(text)) return {value: true}
      if (/^(false|no|off)$/i.test(text)) return {value: false}
      return {problem: `"${text}" is not yes or no.`}
    case 'date':
    case 'datetime': {
      const result = parseDate(text)
      if (!result.ok) return {problem: result.reason}
      return {value: field.kind === 'date' ? result.date : result.iso}
    }
    case 'url':
      return coerceUrl(text)
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
        ? {value: text}
        : {problem: `"${text}" is not an email address.`}
    case 'reference':
      return coerceReference(text, field, options)
    case 'array':
      return coerceArray(text, field, options)
    default:
      return {problem: `${field.title} cannot be filled from frontmatter yet.`}
  }
}
