import {defineConfig} from 'sanity'
import {structureTool} from 'sanity/structure'

import {markdownPorter} from '../src'
import {schemaTypes} from './schemaTypes'

/**
 * A real Studio for trying the plugin, talking to the local mock in mockApi.mjs instead of Sanity.
 * No project, sign-in or network needed: run `npm run dev:api` and `npm run dev:studio`.
 */
export default defineConfig({
  name: 'default',
  title: 'Porter Test Studio',
  projectId: 'mockstudio',
  dataset: 'test',
  apiHost: 'http://localhost:3345',
  plugins: [
    structureTool(),
    markdownPorter({
      documentTypes: ['post', 'article', 'note'],
      aliases: {written: 'publishedAt'},
    }),
  ],
  schema: {types: schemaTypes},
})
