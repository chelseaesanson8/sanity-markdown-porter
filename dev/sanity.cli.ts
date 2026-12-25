import {defineCliConfig} from 'sanity/cli'

export default defineCliConfig({
  api: {projectId: 'mockstudio', dataset: 'test'},
  deployment: {autoUpdates: false},
  server: {port: 3344},
})
