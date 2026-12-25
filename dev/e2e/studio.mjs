/** Shared browser setup: the test Studio, cut off from every address except the local mock. */
import {chromium} from 'playwright'

export const STUDIO = process.env.PORTER_STUDIO_URL ?? 'http://localhost:3344'
export const API = 'http://localhost:3345'
/** Shows its images, but does not allow copying them. */
export const BLOCKED_IMAGE = 'http://localhost:3346/harbour.svg'

/** Pictures drawn on the spot, so no real photo or address is needed. */
export function drawing(label, from, to) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="750" viewBox="0 0 1200 750">
    <defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
    <rect width="1200" height="750" fill="url(#g)"/><text x="60" y="690" font-size="44" fill="#fff" font-family="Georgia">${label}</text></svg>`
}

export async function openStudio({
  scheme = 'dark',
  viewport = {width: 1280, height: 860},
  ...options
} = {}) {
  const browser = await chromium.launch({channel: 'chromium', ...options.launch})
  const context = await browser.newContext({viewport, colorScheme: scheme, ...options.context})
  await context.addInitScript((value) => {
    localStorage.setItem('sanityStudio:ui:colorScheme', value)
  }, scheme)

  await context.route(/^https?:\/\/(?!([\w-]+\.)?localhost)/, async (route) => {
    const url = new URL(route.request().url())
    const cors = {'access-control-allow-origin': '*'}
    if (url.hostname === 'cdn.sanity.io' && url.pathname.startsWith('/images/')) {
      const response = await route.fetch({url: `${API}${url.pathname}`})
      return route.fulfill({response, headers: {...response.headers(), ...cors}})
    }
    if (url.hostname === 'images.example.com') {
      return route.fulfill({
        contentType: 'image/svg+xml',
        headers: cors,
        body: drawing('images.example.com', '#28455c', '#c98b5e'),
      })
    }
    return route.abort()
  })

  context.setDefaultTimeout(10000)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error' && !/ERR_FAILED|404|net::/.test(message.text())) {
      errors.push(message.text().slice(0, 400))
    }
  })
  return {browser, context, page, errors}
}

export async function openTool(page) {
  await page.goto(`${STUDIO}/markdown-porter`)
  await page.getByRole('heading', {name: 'Import a markdown file'}).waitFor({timeout: 60000})
}

/** Drops files the way a person does, through real drag events. */
export async function dropFiles(page, files) {
  const transfer = await page.evaluateHandle((items) => {
    const data = new DataTransfer()
    for (const {name, content, type} of items) data.items.add(new File([content], name, {type}))
    return data
  }, files)
  const zone = page.getByTestId('mdp-drop')
  await zone.dispatchEvent('dragenter', {dataTransfer: transfer})
  await zone.dispatchEvent('dragover', {dataTransfer: transfer})
  await zone.dispatchEvent('drop', {dataTransfer: transfer})
}

/** Goes on from the preview, and waits until images and links have been checked. */
export async function toMapping(page) {
  await page.getByRole('button', {name: 'Continue to mapping'}).click()
  await page.getByRole('button', {name: 'Import as draft'}).and(page.locator(':enabled')).waitFor()
}

export function row(page, label) {
  return page.locator(`tr[data-row="${label}"]`)
}

export async function documentsTitled(title) {
  const documents = await fetch(`${API}/mock/documents`).then((response) => response.json())
  return documents.filter((document) => document.title === title || document.name === title)
}

export async function documentTitled(title) {
  return (await documentsTitled(title))[0]
}

/** Changes the stand-in dataset directly, as another person working in the Studio would. */
export async function mutate(...mutations) {
  await fetch(`${API}/v1/data/mutate/test`, {method: 'POST', body: JSON.stringify({mutations})})
}
