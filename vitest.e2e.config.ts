import {defineConfig} from 'vitest/config'

/** Runs the whole import in a real Studio and browser, against the local mock API. */
export default defineConfig({
  test: {
    include: ['dev/e2e/*.test.mjs'],
    globalSetup: ['dev/e2e/setup.mjs'],
    testTimeout: 60000,
    hookTimeout: 60000,
    maxWorkers: 3,
  },
})
