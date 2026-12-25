import type {Tool} from 'sanity'

import {MarkdownPorterTool} from './components/MarkdownPorterTool'
import {PorterIcon} from './components/PorterIcon'
import type {ResolvedConfig} from './config'

export function createTool(options: ResolvedConfig): Tool<ResolvedConfig> {
  return {
    name: 'markdown-porter',
    title: 'Markdown Porter',
    icon: PorterIcon,
    component: MarkdownPorterTool,
    options,
  }
}
