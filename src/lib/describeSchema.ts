import type {
  BodyShape,
  DocumentTypeInfo,
  FieldInfo,
  FieldKind,
  ImageMember,
  ListOption,
} from '../types'

/** The parts of a compiled Sanity schema type this file reads. */
export interface SchemaTypeLike {
  name: string
  title?: string
  jsonType?: string
  type?: SchemaTypeLike | null
  fields?: {name: string; type: SchemaTypeLike}[]
  of?: SchemaTypeLike[]
  to?: SchemaTypeLike | SchemaTypeLike[]
  weak?: boolean
  hidden?: unknown
  readOnly?: unknown
  options?: unknown
  decorators?: {value: string}[]
  annotations?: SchemaTypeLike[]
}

export interface SchemaLike {
  getTypeNames(): string[]
  get(name: string): unknown
}

function isA(type: SchemaTypeLike | null | undefined, name: string): boolean {
  for (let current = type; current; current = current.type) {
    if (current.name === name) return true
  }
  return false
}

const SIMPLE_KINDS: FieldKind[] = [
  'slug',
  'datetime',
  'date',
  'url',
  'email',
  'text',
  'string',
  'number',
  'boolean',
  'image',
]

function option(type: SchemaTypeLike, name: string): unknown {
  return typeof type.options === 'object' && type.options !== null
    ? (type.options as Record<string, unknown>)[name]
    : undefined
}

function listOptions(type: SchemaTypeLike): ListOption[] | undefined {
  const list = option(type, 'list')
  if (!Array.isArray(list) || list.length === 0) return undefined
  return list.flatMap((item): ListOption[] => {
    if (typeof item === 'object' && item !== null && 'value' in item) {
      const value = item.value as ListOption['value']
      return [{value, title: String((item as {title?: unknown}).title ?? value)}]
    }
    return ['string', 'number', 'boolean'].includes(typeof item)
      ? [{value: item, title: String(item)}]
      : []
  })
}

function fieldNamed(type: SchemaTypeLike, pattern: RegExp): string | undefined {
  return type.fields?.find((field) => pattern.test(field.name))?.name
}

function imageMember(type: SchemaTypeLike): ImageMember {
  return {
    name: type.name,
    altField: fieldNamed(type, /^alt(ernative)?(text)?$/i),
    captionField: fieldNamed(type, /^caption$/i),
  }
}

function referenceTargets(type: SchemaTypeLike): string[] {
  const {to} = type
  if (!to) return []
  return (Array.isArray(to) ? to : [to]).map((target) => target.name)
}

function values(type: SchemaTypeLike | undefined): string[] {
  return (type && listOptions(type)?.map((item) => String(item.value))) || []
}

function describeBody(type: SchemaTypeLike): BodyShape | undefined {
  const members = type.of ?? []
  const block = members.find((member) => isA(member, 'block'))
  if (!block) return undefined
  const blockField = (name: string) => block.fields?.find((field) => field.name === name)?.type
  const children = blockField('children')?.of ?? []
  const span = children.find((child) => child.name === 'span')
  const objects = members.filter((member) => member !== block)

  const shape: BodyShape = {
    blockName: block.name,
    styles: values(blockField('style')),
    lists: values(blockField('listItem')),
    decorators: span?.decorators?.map((decorator) => decorator.value) ?? [],
  }
  if (shape.styles.length === 0) shape.styles = ['normal']

  const HREF = /^(href|url)$/i
  const link =
    span?.annotations?.find((item) => item.name === 'link' && fieldNamed(item, HREF)) ??
    span?.annotations?.find((item) => fieldNamed(item, HREF))
  if (link) {
    shape.link = {
      name: link.name,
      hrefField: fieldNamed(link, HREF) as string,
      titleField: fieldNamed(link, /^title$/i),
    }
  }

  const code = objects.find((item) => /code/i.test(item.name) && fieldNamed(item, /^code$/i))
  if (code) {
    shape.code = {
      name: code.name,
      codeField: fieldNamed(code, /^code$/i) as string,
      languageField: fieldNamed(code, /^lang(uage)?$/i),
    }
  }

  const image = objects.find((item) => isA(item, 'image'))
  if (image) shape.image = imageMember(image)
  const inlineImage = children.find((item) => isA(item, 'image'))
  if (inlineImage) shape.inlineImage = imageMember(inlineImage)

  // The shape written by @sanity/table: rows of `{cells: string[]}`.
  const table = objects.find((item) => /table/i.test(item.name) && fieldNamed(item, /^rows$/))
  const row = table?.fields?.find((field) => field.name === 'rows')?.type.of?.[0]
  const cells = row?.fields?.find((field) => field.name === 'cells')?.type.of?.[0]
  if (table && row && cells && isA(cells, 'string')) {
    shape.table = {name: table.name, rowName: row.name}
  }

  shape.divider = objects.find((item) =>
    /^(divider|horizontal-?rule|hr|separator|break)$/i.test(item.name),
  )?.name

  return shape
}

function describeArray(info: FieldInfo, type: SchemaTypeLike): FieldInfo {
  const body = describeBody(type)
  if (body) return {...info, kind: 'portableText', body}

  const members = type.of ?? []
  if (members.length !== 1) return info
  const [member] = members
  const base = {typeName: member.name, list: listOptions(type) ?? listOptions(member)}
  if (isA(member, 'reference')) {
    return {
      ...info,
      kind: 'array',
      item: {...base, kind: 'reference'},
      referenceTo: referenceTargets(member),
      weakReference: member.weak,
    }
  }
  if (isA(member, 'number')) return {...info, kind: 'array', item: {...base, kind: 'number'}}
  if (member.jsonType === 'string' && !isA(member, 'date') && !isA(member, 'datetime')) {
    return {...info, kind: 'array', item: {...base, kind: 'string'}}
  }
  return info
}

function describeField(field: {name: string; type: SchemaTypeLike}): FieldInfo {
  const {name, type} = field
  const info: FieldInfo = {
    name,
    title: type.title || name,
    kind: 'unsupported',
    typeName: type.name,
  }

  if (type.jsonType === 'array') return describeArray(info, type)
  if (isA(type, 'crossDatasetReference') || isA(type, 'globalDocumentReference')) return info
  if (isA(type, 'reference')) {
    return {
      ...info,
      kind: 'reference',
      referenceTo: referenceTargets(type),
      weakReference: type.weak,
    }
  }

  const kind = SIMPLE_KINDS.find((candidate) => isA(type, candidate))
  if (!kind) return info
  info.kind = kind
  if (kind === 'string' || kind === 'number') info.list = listOptions(type)
  if (kind === 'image') info.image = imageMember(type)
  if (kind === 'slug') {
    const source = option(type, 'source')
    const maxLength = option(type, 'maxLength')
    if (typeof source === 'string') info.slugSource = source
    if (typeof maxLength === 'number') info.slugMaxLength = maxLength
  }
  return info
}

/** Reads a compiled document type into plain field definitions. */
export function describeDocumentType(type: SchemaTypeLike): DocumentTypeInfo {
  return {
    name: type.name,
    title: type.title || type.name,
    fields: (type.fields ?? [])
      .filter(({name, type: fieldType}) => !name.startsWith('_') && fieldType.hidden !== true)
      .map(describeField),
  }
}

/** Lists the document types an editor can import into, limited to `allowed` when given. */
export function describeSchema(schema: SchemaLike, allowed: string[] | null): DocumentTypeInfo[] {
  const names = allowed ?? schema.getTypeNames()
  return names.flatMap((name) => {
    const type = schema.get(name) as SchemaTypeLike | undefined
    if (!type || type.name === 'document' || !isA(type.type, 'document')) return []
    if (!allowed && /^(sanity|assist|system)\./.test(name)) return []
    return [describeDocumentType(type)]
  })
}
