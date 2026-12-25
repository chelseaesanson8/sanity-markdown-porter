import type {
  DocumentTypeInfo,
  FieldInfo,
  ImageState,
  ImportNotice,
  MappingRow,
  ParsedMarkdown,
  PortableBlock,
} from '../types'
import {autoMap, findBodyField, findTitleField, isBodyField} from './autoMapper'
import {coerceValue, type ReferenceLookup, splitList} from './coerceValue'
import {cleanImageSource} from './images'
import {slugify} from './slugify'
import {createKey, fitToSchema, parseBody, type ParsedBody, toPlainText} from './toPortableText'

/** Stands in for an asset id until the image has been uploaded. */
export const PENDING_ASSET = 'pending-upload:'

export interface BuildRowsOptions {
  aliases?: Record<string, string[]>
  bodyField?: string
}

/** The mapping table for a file and a document type, before the editor touches it. */
export function buildRows(
  parsed: ParsedMarkdown,
  type: DocumentTypeInfo,
  options: BuildRowsOptions = {},
): MappingRow[] {
  const body = parsed.body.trim() ? findBodyField(type.fields, options.bodyField) : undefined
  const {mapped, unmatched} = autoMap(parsed.frontmatter, type.fields, {
    aliases: options.aliases,
    reserved: body ? [body.name] : [],
  })
  const row = (partial: Partial<MappingRow> & Pick<MappingRow, 'id' | 'source' | 'label'>) => ({
    value: null,
    text: '',
    edited: false,
    target: null,
    match: null,
    ignored: false,
    ...partial,
  })

  const rows: MappingRow[] = parsed.frontmatter.map(({key, value, text}, index) => {
    const match = mapped.find((item) => item.key === key)
    return row({
      id: `frontmatter-${index}`,
      source: 'frontmatter',
      label: key,
      value,
      text,
      target: match?.target ?? null,
      match: match?.match ?? null,
      reason: unmatched.find((item) => item.key === key)?.reason,
      // A key with nothing after it has nothing to import.
      ignored: text.trim() === '',
    })
  })
  const isTaken = (name: string) => rows.some((item) => item.target === name && !item.ignored)

  const titleField = findTitleField(type.fields)
  if (parsed.heading && titleField && !isTaken(titleField.name)) {
    rows.unshift(
      row({
        id: 'heading',
        source: 'heading',
        label: 'First heading',
        value: parsed.heading.text,
        text: parsed.heading.text,
        target: titleField.name,
        match: 'alias',
      }),
    )
  }

  const slugField = type.fields.find((field) => field.kind === 'slug')
  if (slugField && !isTaken(slugField.name)) {
    rows.push(
      row({id: 'slug', source: 'slug', label: 'Slug', target: slugField.name, match: 'exact'}),
    )
  }

  if (parsed.body.trim()) {
    rows.push(
      row({
        id: 'body',
        source: 'body',
        label: 'Body',
        value: parsed.body,
        target: body?.name ?? null,
        match: body ? 'exact' : null,
        reason: body ? undefined : 'No rich text or text field was found for the body.',
      }),
    )
  }
  return rows
}

const BODY_SCORE: Partial<Record<FieldInfo['kind'], number>> = {portableText: 3, text: 1}

/** Suggests the type whose fields fit the file best. */
export function suggestType(
  parsed: ParsedMarkdown,
  types: DocumentTypeInfo[],
  aliases?: Record<string, string[]>,
): DocumentTypeInfo | undefined {
  const score = (type: DocumentTypeInfo): number => {
    const body = findBodyField(type.fields)
    const {mapped} = autoMap(parsed.frontmatter, type.fields, {aliases})
    const names = mapped.reduce((sum, {match}) => sum + (match === 'fuzzy' ? 0.5 : 1), 0)
    const forBody = body ? BODY_SCORE[body.kind] : 0
    return names + (forBody ?? 0) + (findTitleField(type.fields) ? 1 : 0)
  }
  return [...types].sort((a, b) => score(b) - score(a))[0]
}

/** The title being imported, which the slug follows until the editor types a slug. */
export function findSlugText(rows: MappingRow[], type: DocumentTypeInfo): string {
  const slugRow = rows.find((row) => row.source === 'slug')
  if (!slugRow) return ''
  if (slugRow.edited) return slugRow.text
  const field = type.fields.find((item) => item.name === slugRow.target)
  const sourceName = field?.slugSource ?? findTitleField(type.fields)?.name
  const mappedTo = (name?: string) =>
    rows.find((row) => name && row.target === name && !row.ignored && row.source !== 'slug')
  const source = mappedTo(sourceName) ?? mappedTo(findTitleField(type.fields)?.name)
  return source ? slugify(source.text, field?.slugMaxLength) : ''
}

/** Whether the first heading is used as a field, in which case the body should not repeat it. */
export function headingIsUsed(rows: MappingRow[]): boolean {
  return rows.some((row) => row.source === 'heading' && row.target && !row.ignored)
}

export function parseBodyFor(parsed: ParsedMarkdown, withoutHeading: boolean): ParsedBody {
  return parseBody(withoutHeading && parsed.heading ? parsed.heading.bodyWithout : parsed.body)
}

export function bodyMarkdown(parsed: ParsedMarkdown, rows: MappingRow[]): string {
  const source = headingIsUsed(rows) && parsed.heading ? parsed.heading.bodyWithout : parsed.body
  return source.trim()
}

export interface BuildInput {
  parsed: ParsedMarkdown
  body: ParsedBody
  type: DocumentTypeInfo
  rows: MappingRow[]
  images: Record<string, ImageState>
  /** Source key of an image added by hand for the featured image field. */
  featured?: {field: string; src: string}
  lookupReference: ReferenceLookup
}

export interface BuiltDocument {
  /** The document without an `_id`. Images point at `pending-upload:` ids. */
  document: Record<string, unknown> & {_type: string}
  /** What is wrong with a row, by row id. */
  problems: Record<string, string>
  notices: ImportNotice[]
  /** Image sources that need uploading before the document is created. */
  uploads: string[]
}

interface FilledField {
  value?: unknown
  problem?: string
  notices?: ImportNotice[]
}

type PlaceImage = (src: string) => {assetRef: string} | null

function fillBody(input: BuildInput, field: FieldInfo, placeImage: PlaceImage): FilledField {
  const {parsed, body, rows} = input
  if (field.kind === 'portableText' && field.body) {
    const fitted = fitToSchema(body.blocks, field.body, placeImage)
    return {value: fitted.blocks, notices: [...body.notices, ...fitted.notices]}
  }
  if (field.kind === 'text') {
    const message = `The body is stored as markdown, because ${field.title} is a plain text field. Images stay as links.`
    return {value: bodyMarkdown(parsed, rows), notices: [{level: 'changed', message}]}
  }
  if (isBodyField(field)) {
    const message = `The body lost its formatting and images, because ${field.title} is a single line field.`
    return {
      value: toPlainText(body.blocks).replace(/\s*\n\s*/g, ' '),
      notices: [...body.notices, {level: 'changed', message}],
    }
  }
  return {problem: `${field.title} cannot hold the body.`}
}

function fillField(
  input: BuildInput,
  row: MappingRow,
  field: FieldInfo,
  placeImage: PlaceImage,
): FilledField {
  if (row.source === 'body') return fillBody(input, field, placeImage)

  const text = row.source === 'slug' ? findSlugText(input.rows, input.type) : row.text
  if (row.source === 'slug' && !text) return {problem: 'There is no title to make a slug from.'}
  if (field.kind === 'image') {
    const image = placeImage(cleanImageSource(text))
    return {value: image ? imageValue(image.assetRef) : undefined}
  }
  if (field.kind === 'portableText' && field.body) {
    return {value: fitToSchema(parseBody(text).blocks, field.body, () => null).blocks}
  }
  const {lookupReference} = input
  return coerceValue(text, field, {lookupReference, createKey})
}

function imageValue(assetRef: string): Record<string, unknown> {
  return {_type: 'image', asset: {_type: 'reference', _ref: assetRef}}
}

/** Combines the file and the editor's choices into a document, and lists what will not make it. */
export function buildDocument(input: BuildInput): BuiltDocument {
  const {type, rows, images, featured} = input
  const document: BuiltDocument['document'] = {_type: type.name}
  const problems: Record<string, string> = {}
  const notices: ImportNotice[] = []
  const uploads = new Set<string>()
  const leftOut = (message: string) => notices.push({level: 'left-out', message})

  const placeImage: PlaceImage = (src) => {
    if (images[src]?.status !== 'ready') return null
    uploads.add(src)
    return {assetRef: `${PENDING_ASSET}${src}`}
  }

  for (const row of rows) {
    const field = row.ignored ? undefined : type.fields.find(({name}) => name === row.target)
    if (!field) {
      if (row.source === 'body') leftOut('The whole body.')
      // An unused heading stays in the body, and an unused slug never came from the file.
      else if (row.source === 'frontmatter' && row.text.trim()) {
        leftOut(`${row.label}: ${shorten(row.text)}`)
      }
      continue
    }
    const filled = fillField(input, row, field, placeImage)
    if (filled.value !== undefined) document[field.name] = filled.value
    if (filled.notices) notices.push(...filled.notices)
    if (filled.problem) {
      problems[row.id] = filled.problem
      leftOut(`${field.title}: ${filled.problem}`)
    }
  }

  const featuredImage = featured && placeImage(featured.src)
  if (featuredImage) document[featured.field] = imageValue(featuredImage.assetRef)

  for (const image of Object.values(images)) {
    if (image.status !== 'ready') leftOut(`Image: ${image.fileName}`)
  }
  return {document, problems, notices, uploads: Array.from(uploads)}
}

/** Names of linked documents to look up, grouped by the types they may be. */
export function wantedReferences(
  rows: MappingRow[],
  type: DocumentTypeInfo,
): {types: string[]; names: string[]}[] {
  return rows.flatMap((row) => {
    const field = type.fields.find((item) => item.name === row.target)
    if (row.ignored || !field?.referenceTo?.length) return []
    const all = splitList(row.text)
    const names = field.kind === 'reference' ? splitList(row.text.replace(/[,;\n]/g, ' ')) : all
    return names.length > 0 ? [{types: field.referenceTo, names}] : []
  })
}

/** Swaps `pending-upload:` ids for real asset ids. */
export function resolveAssets<T>(value: T, assetIds: Record<string, string>): T {
  if (Array.isArray(value)) return value.map((item) => resolveAssets(item, assetIds)) as T
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      if (key === '_ref' && typeof item === 'string' && item.startsWith(PENDING_ASSET)) {
        const id = assetIds[item.slice(PENDING_ASSET.length)]
        if (!id) throw new Error(`Image was not uploaded: ${item.slice(PENDING_ASSET.length)}`)
        return [key, id]
      }
      return [key, resolveAssets(item, assetIds)]
    }),
  ) as T
}

export function bodyBlocks(document: BuiltDocument['document'], field?: string): PortableBlock[] {
  const value = field ? document[field] : undefined
  return Array.isArray(value) ? (value as PortableBlock[]) : []
}

function shorten(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 77)}...` : line
}
