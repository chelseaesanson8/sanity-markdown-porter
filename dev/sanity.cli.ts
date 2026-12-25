import {fileURLToPath} from 'node:url'

import {defineCliConfig} from 'sanity/cli'

const entry = process.env.PORTER_BUILD ? '../dist/index.js' : '../src/index.ts'

export default defineCliConfig({
  api: {projectId: 'mockstudio', dataset: 'test'},
  deployment: {autoUpdates: false},
  server: {port: Number(process.env.PORTER_STUDIO_PORT ?? 3344)},
  vite: {
    resolve: {
      alias: {'sanity-markdown-porter': fileURLToPath(new URL(entry, import.meta.url))},
    },
  },
})
