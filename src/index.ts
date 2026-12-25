import {definePlugin} from 'sanity'

import {type MarkdownPorterConfig, resolveConfig} from './config'
import {createTool} from './tool'

export type {MarkdownPorterConfig}

/**
 * Adds a Markdown Porter tool to the Studio, for importing .md files as structured documents.
 *
 * @public
 */
export const markdownPorter = definePlugin<MarkdownPorterConfig | void>((config) => ({
  name: 'sanity-markdown-porter',
  tools: [createTool(resolveConfig(config))],
}))
