import type {FieldInfo, FrontmatterEntry, MatchKind} from '../types'

/** Names that mean the same thing, most typical first. */
const ALIAS_GROUPS: string[][] = [
  ['title', 'heading', 'headline', 'name', 'pagetitle', 'posttitle', 'subject'],
  ['slug', 'permalink', 'handle', 'urlslug', 'path'],
  [
    'publishedat',
    'publishdate',
    'datepublished',
    'publicationdate',
    'pubdate',
    'published',
    'releasedate',
    'date',
    'created',
    'createdat',
    'createdtime',
  ],
  [
    'updatedat',
    'updated',
    'lastmod',
    'lastmodified',
    'modified',
    'lastupdated',
    'lastedited',
    'lasteditedtime',
  ],
  ['excerpt', 'summary', 'description', 'abstract', 'teaser', 'dek', 'intro', 'standfirst', 'lede'],
  ['seodescription', 'metadescription'],
  ['seotitle', 'metatitle'],
  [
    'mainimage',
    'featuredimage',
    'featuredimg',
    'coverimage',
    'cover',
    'heroimage',
    'hero',
    'image',
    'banner',
    'thumbnail',
    'poster',
    'photo',
  ],
  ['tags', 'categories', 'topics', 'keywords', 'labels', 'tag', 'category', 'topic'],
  ['author', 'authors', 'byline', 'writer', 'creator', 'writtenby', 'by'],
  ['subtitle', 'subheading', 'tagline', 'strapline'],
  ['body', 'content', 'bodytext', 'text', 'article', 'maincontent', 'copy', 'markdown'],
]

const BODY_GROUP = ALIAS_GROUPS[ALIAS_GROUPS.length - 1]
const IMAGE_GROUP = ALIAS_GROUPS[7]
const TITLE_GROUP = ALIAS_GROUPS[0]

export function normalizeName(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

function words(name: string): string[] {
  return name
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({length: b.length + 1}, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    previous = current
  }
  return previous[b.length]
}

/** 0 to 1. Close spellings and names sharing whole words score high. */
export function similarity(a: string, b: string): number {
  const [left, right] = [normalizeName(a), normalizeName(b)]
  if (!left || !right) return 0
  const spelling = 1 - editDistance(left, right) / Math.max(left.length, right.length)
  const [aWords, bWords] = [words(a), words(b)]
  const [short, long] = aWords.length <= bWords.length ? [aWords, bWords] : [bWords, aWords]
  const shared = short.filter((word) => word.length > 3 && long.includes(word)).length
  const overlap =
    shared === short.length && shared > 0 ? 0.7 + 0.2 * (short.length / long.length) : 0
  return Math.max(spelling, overlap)
}

function isEmpty(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  )
}

/** Whether a value of this shape could go in the field at all. */
export function isCompatible(value: unknown, field: FieldInfo): boolean {
  const {kind} = field
  if (kind === 'unsupported') return false
  if (Array.isArray(value)) {
    if (value.some((item) => typeof item === 'object' && item !== null)) return false
    return kind === 'array' || (value.length === 1 && isCompatible(value[0], field))
  }
  switch (typeof value) {
    case 'boolean':
      return kind === 'boolean' || (kind === 'string' && !field.list)
    case 'number':
      if (kind === 'array') return field.item?.kind === 'number'
      return ['number', 'string', 'text', 'slug'].includes(kind)
    case 'string':
      if (kind === 'number') return value.trim() !== '' && Number.isFinite(Number(value))
      if (kind === 'boolean') return /^(true|false|yes|no|on|off)$/i.test(value.trim())
      return true
    default:
      return false
  }
}

export interface Match {
  key: string
  target: string
  match: Exclude<MatchKind, 'manual'>
}

export interface AutoMapResult {
  mapped: Match[]
  unmatched: {key: string; reason: string}[]
}

export interface AutoMapOptions {
  /** Frontmatter name to field names, from the plugin config. */
  aliases?: Record<string, string[]>
  /** Fields that are already spoken for, such as the body field. */
  reserved?: string[]
}

const FUZZY_THRESHOLD = 0.75

/**
 * Pairs frontmatter keys with schema fields. Takes plain field definitions, so it runs anywhere.
 *
 * 1. Exact: the same name or title. Aliases from the plugin config count as exact intent.
 * 2. Alias, then fuzzy: common synonyms, then close spellings.
 * 3. Type filter: a pair is only kept if the value can go in that kind of field.
 * 4. Unmatched: everything else is returned with a reason, for the editor to decide.
 */
export function autoMap(
  entries: Pick<FrontmatterEntry, 'key' | 'value'>[],
  fields: FieldInfo[],
  options: AutoMapOptions = {},
): AutoMapResult {
  const reserved = new Set(options.reserved)
  const available = fields.filter((field) => !reserved.has(field.name))
  const configured = Object.entries(options.aliases ?? {}).map(
    ([key, targets]) => [normalizeName(key), targets] as const,
  )

  interface Candidate extends Match {
    rank: number
    field: FieldInfo
  }
  const candidates: Candidate[] = []

  for (const {key} of entries) {
    const name = normalizeName(key)
    const custom = configured.find(([alias]) => alias === name)?.[1] ?? []
    for (const field of available) {
      const fieldName = normalizeName(field.name)
      const customIndex = custom.indexOf(field.name)
      const group = ALIAS_GROUPS.find((names) => names.includes(name) && names.includes(fieldName))
      const score = similarity(key, field.name)
      const base = {key, target: field.name, field}

      if (customIndex >= 0) candidates.push({...base, match: 'alias', rank: customIndex / 100})
      else if (key === field.name) candidates.push({...base, match: 'exact', rank: 1})
      else if (name && name === fieldName) candidates.push({...base, match: 'exact', rank: 1.1})
      else if (name && name === normalizeName(field.title)) {
        candidates.push({...base, match: 'exact', rank: 1.2})
      } else if (group) {
        const distance = group.indexOf(name) + group.indexOf(fieldName)
        candidates.push({...base, match: 'alias', rank: 2 + distance / 100})
      } else if (score >= FUZZY_THRESHOLD) {
        candidates.push({...base, match: 'fuzzy', rank: 4 - score})
      }
    }
  }

  const values = new Map(entries.map(({key, value}) => [key, value]))
  const mapped = new Map<string, Match>()
  const taken = new Set<string>()
  const wrongType = new Map<string, FieldInfo>()
  const claimed = new Map<string, FieldInfo>()

  for (const {key, target, match, field} of candidates.sort((a, b) => a.rank - b.rank)) {
    if (mapped.has(key)) continue
    const value = values.get(key)
    if (!isEmpty(value) && !isCompatible(value, field)) {
      if (!wrongType.has(key)) wrongType.set(key, field)
    } else if (taken.has(target)) {
      if (!claimed.has(key)) claimed.set(key, field)
    } else {
      mapped.set(key, {key, target, match})
      taken.add(target)
    }
  }

  return {
    mapped: entries.flatMap(({key}) => mapped.get(key) ?? []),
    unmatched: entries
      .filter(({key}) => !mapped.has(key))
      .map(({key, value}) => {
        const mismatch = wrongType.get(key)
        const other = claimed.get(key)
        if (mismatch) return {key, reason: `The value does not fit the ${mismatch.title} field.`}
        if (other) return {key, reason: `${other.title} is already filled by another field.`}
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          return {key, reason: 'Grouped values cannot be imported yet.'}
        }
        return {key, reason: 'No field with a similar name.'}
      }),
  }
}

function firstInGroup(fields: FieldInfo[], group: string[]): FieldInfo | undefined {
  return [...fields]
    .filter((field) => group.includes(normalizeName(field.name)))
    .sort((a, b) => group.indexOf(normalizeName(a.name)) - group.indexOf(normalizeName(b.name)))[0]
}

/** Picks the field for the body: the configured one, else the best Portable Text or text field. */
export function findBodyField(fields: FieldInfo[], configured?: string): FieldInfo | undefined {
  const choice = fields.find((field) => field.name === configured && isBodyField(field))
  if (choice) return choice
  const rich = fields.filter((field) => field.kind === 'portableText')
  const plain = fields.filter((field) => field.kind === 'text')
  return (
    firstInGroup(rich, BODY_GROUP) ??
    firstInGroup(plain, BODY_GROUP) ??
    rich.find((field) => !ALIAS_GROUPS[4].includes(normalizeName(field.name)))
  )
}

export function isBodyField(field: FieldInfo): boolean {
  return ['portableText', 'text', 'string'].includes(field.kind) && !field.list
}

/** The image field that stands for the whole document, if the type has one. */
export function findFeaturedImageField(fields: FieldInfo[]): FieldInfo | undefined {
  const images = fields.filter((field) => field.kind === 'image')
  return firstInGroup(images, IMAGE_GROUP) ?? images[0]
}

export function findTitleField(fields: FieldInfo[]): FieldInfo | undefined {
  return firstInGroup(
    fields.filter((field) => field.kind === 'string' || field.kind === 'text'),
    TITLE_GROUP,
  )
}
