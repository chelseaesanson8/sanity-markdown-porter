import {definePlugin} from 'sanity'
import {DocumentIcon} from '@sanity/icons'
import {MarkdownPorterTool} from './tool'

interface MyPluginConfig {
  /* nothing here yet */
}

export const markdownPorter = definePlugin<MyPluginConfig | void>((config = {}) => {
  // eslint-disable-next-line no-console
  console.log('hello from sanity-markdown-porter')
  return {
    name: 'sanity-markdown-porter',
    tools: (prev) => [
      ...prev,
      {
        name: 'markdown-porter',
        title: 'Markdown Porter',
        icon: DocumentIcon,
        component: MarkdownPorterTool,
      },
    ],
  }
})