/** What the editor asked for: keep the document as a draft, or publish it straight away. */
export type ImportAction = 'draft' | 'publish'

/** The kinds of schema field the importer knows how to fill. */
export type FieldKind =
  | 'string'
  | 'text'
  | 'slug'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'url'
  | 'email'
  | 'image'
  | 'reference'
  | 'array'
  | 'portableText'
  | 'unsupported'

export interface ListOption {
  title: string
  value: string | number | boolean
}

export interface ImageMember {
  /** The `_type` to write. */
  name: string
  altField?: string
  captionField?: string
}

/** What a Portable Text field accepts, read from the Studio schema. */
export interface BodyShape {
  blockName: string
  styles: string[]
  lists: string[]
  decorators: string[]
  link?: {name: string; hrefField: string; titleField?: string}
  code?: {name: string; codeField: string; languageField?: string}
  image?: ImageMember
  inlineImage?: ImageMember
  table?: {name: string; rowName: string}
  divider?: string
}

/** A schema field in plain data, so mapping logic never needs a running Studio. */
export interface FieldInfo {
  name: string
  title: string
  kind: FieldKind
  /** The name of the type in the schema, for example `datetime` or `blockContent`. */
  typeName: string
  /** Allowed values, for string and number fields with `options.list`. */
  list?: ListOption[]
  /** For arrays: what each item is. */
  item?: {kind: 'string' | 'number' | 'reference'; typeName: string; list?: ListOption[]}
  /** For references: the document types that can be linked. */
  referenceTo?: string[]
  weakReference?: boolean
  body?: BodyShape
  image?: ImageMember
  slugSource?: string
  slugMaxLength?: number
}

export interface DocumentTypeInfo {
  name: string
  title: string
  fields: FieldInfo[]
}

export interface FrontmatterEntry {
  key: string
  value: unknown
  /** The value as it was typed, so `1.10` stays `1.10` when it goes into a text field. */
  text: string
}

export interface ParsedMarkdown {
  fileName: string
  frontmatter: FrontmatterEntry[]
  body: string
  /** A leading `# Heading`, offered as the title when frontmatter has none. */
  heading?: {text: string; bodyWithout: string}
  notices: string[]
}

export type MatchKind = 'exact' | 'alias' | 'fuzzy' | 'manual'

export type RowStatus = 'mapped' | 'unmatched' | 'ignored'

export interface MappingRow {
  id: string
  source: 'frontmatter' | 'heading' | 'slug' | 'body'
  label: string
  value: unknown
  /** Editable text version of the value. */
  text: string
  /** True once the editor has typed over the value. */
  edited: boolean
  target: string | null
  match: MatchKind | null
  ignored: boolean
  /** Why nothing matched, shown to the editor. */
  reason?: string
}

export type ImageStatus = 'checking' | 'ready' | 'needs-file' | 'blocked' | 'ignored'

export interface ImageState {
  src: string
  kind: 'remote' | 'local'
  alt?: string
  uses: number
  status: ImageStatus
  message?: string
  file?: Blob
  fileName: string
  previewUrl?: string
}

/** Something the editor should know before importing. */
export interface ImportNotice {
  /** `left-out`: content that will not reach the document. `changed`: kept, but in another form. */
  level: 'left-out' | 'changed'
  message: string
}

export interface PortableBlock {
  _type: string
  _key: string
  [key: string]: unknown
}
