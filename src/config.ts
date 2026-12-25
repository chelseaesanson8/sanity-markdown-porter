import type {ImportAction} from './types'

/** @public */
export interface MarkdownPorterConfig {
  /**
   * Document types editors can import into, by schema name.
   * Leave out to offer every document type in the Studio.
   */
  documentTypes?: string[]
  /**
   * Which field receives the markdown body, per document type.
   * Example: `{post: 'content'}`. Without it, the best matching field is picked.
   */
  bodyField?: Record<string, string>
  /**
   * Extra frontmatter names for your fields, checked before anything else.
   * Example: `{date: 'publishedAt', tags: ['categories', 'topics']}`.
   */
  aliases?: Record<string, string | string[]>
  /** Which action is highlighted for editors. Defaults to `draft`. */
  defaultAction?: 'draft' | 'publish'
}

export interface ResolvedConfig {
  documentTypes: string[] | null
  bodyField: Record<string, string>
  aliases: Record<string, string[]>
  defaultAction: ImportAction
}

export function resolveConfig(config: MarkdownPorterConfig | void): ResolvedConfig {
  const {documentTypes, bodyField, aliases, defaultAction} = config || {}
  return {
    documentTypes: documentTypes && documentTypes.length > 0 ? documentTypes : null,
    bodyField: bodyField ?? {},
    aliases: Object.fromEntries(
      Object.entries(aliases ?? {}).map(([key, value]) => [
        key,
        Array.isArray(value) ? value : [value],
      ]),
    ),
    defaultAction: defaultAction === 'publish' ? 'publish' : 'draft',
  }
}
