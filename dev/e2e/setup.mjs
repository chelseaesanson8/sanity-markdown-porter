/** Starts the mock API and the test Studio when they are not running yet, and stops them after. */
import {spawn} from 'node:child_process'
import {API, STUDIO} from './studio.mjs'

const isUp = (url) =>
  fetch(url).then(
    () => true,
    () => false,
  )

async function ensure(url, script) {
  if (await isUp(url)) return null
  const child = spawn('npm', ['run', script], {
    stdio: 'ignore',
    detached: true,
    env: {...process.env, DO_NOT_TRACK: '1'},
  })
  for (let tries = 0; tries < 120; tries++) {
    if (await isUp(url)) return child
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`${script} did not start`)
}

export default async function setup() {
  const children = await Promise.all([
    ensure(`${API}/mock/documents`, 'dev:api'),
    ensure(STUDIO, 'dev:studio'),
  ])
  return () => children.forEach((child) => child && process.kill(-child.pid))
}
