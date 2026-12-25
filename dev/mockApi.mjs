/**
 * A stand-in for the Sanity API, kept in memory, so the test Studio never touches a real project.
 * It covers what the Studio and the importer use: queries, documents, mutations, listeners, images.
 */
import {randomUUID} from 'node:crypto'
import {createServer} from 'node:http'

import {evaluate, parse} from 'groq-js'

const PORT = Number(process.env.MOCK_API_PORT ?? 3345)
const now = () => new Date().toISOString()

const user = {
  id: 'mock-user',
  name: 'Test Editor',
  email: '',
  role: 'administrator',
  roles: [{name: 'administrator', title: 'Administrator'}],
  provider: 'mock',
}

const documents = new Map()
const assets = new Map()
const listeners = new Set()
/** Set over HTTP by tests, to answer the next new document of one type with an error, or not at all. */
let failNext = null
let listenerCount = 0

function store(doc) {
  const saved = {_createdAt: now(), ...doc, _updatedAt: now(), _rev: randomUUID()}
  documents.set(saved._id, saved)
  return saved
}

function seed() {
  documents.clear()
  assets.clear()
  for (const title of ['Gardening', 'Food', 'Travel']) {
    store({_id: `category-${title.toLowerCase()}`, _type: 'category', title})
  }
  store({_id: 'author-robin', _type: 'author', name: 'Robin Vale'})
  store({
    _id: 'post-first',
    _type: 'post',
    title: 'Five Soups for a Cold Week',
    slug: {_type: 'slug', current: 'five-soups-for-a-cold-week'},
  })
}
seed()

async function query(groq, params, perspective) {
  let dataset = [...documents.values()]
  if (perspective === 'published') dataset = dataset.filter((d) => !d._id.startsWith('drafts.'))
  if (perspective === 'drafts' || perspective === 'previewDrafts') {
    dataset = dataset
      .filter((d) => d._id.startsWith('drafts.') || !documents.has(`drafts.${d._id}`))
      .map((d) => ({...d, _id: d._id.replace('drafts.', ''), _originalId: d._id}))
  }
  // groq-js has no full text search. The document lists only use it to match everything.
  const runnable = groq.replace(/\(\[@, _id\] match text::query\(\$__query\)[^)]*\)\)/, 'true')
  const value = await evaluate(parse(runnable, {params}), {dataset, params})
  return value.get()
}

function applyPatch(doc, patch) {
  const next = structuredClone(doc)
  Object.assign(next, patch.set ?? {})
  for (const [key, value] of Object.entries(patch.setIfMissing ?? {})) next[key] ??= value
  for (const key of patch.unset ?? []) delete next[key]
  return next
}

function mutate(mutations) {
  const transactionId = randomUUID()
  const results = []
  for (const mutation of mutations) {
    const [kind] = Object.keys(mutation)
    const body = mutation[kind]
    const id = body._id ?? body.id
    const previous = documents.get(id)
    if (kind === 'create' && previous) {
      return {status: 409, body: {error: {description: `Document by ID "${id}" already exists`}}}
    }
    if (kind === 'delete') documents.delete(id)
    else if (kind === 'patch' && previous) store(applyPatch(previous, body))
    else if (kind !== 'createIfNotExists' || !previous) store(body)
    const document = documents.get(id)
    results.push({id, operation: previous ? 'update' : 'create', document})
    for (const listener of listeners) {
      listener({
        eventId: `${transactionId}#${id}`,
        documentId: id,
        transactionId,
        transition: previous ? 'update' : 'appear',
        identity: user.id,
        mutations,
        result: document,
        previousRev: previous?._rev,
        resultRev: document?._rev,
        timestamp: now(),
        visibility: 'transaction',
        transactionTotalEvents: 1,
        transactionCurrentEvent: 1,
      })
    }
  }
  return {status: 200, body: {transactionId, results}}
}

/** Reads the size from PNG and JPEG headers, which the Studio needs to lay images out. */
function imageSize(bytes) {
  if (bytes.readUInt32BE(0) === 0x89504e47) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
  if (bytes.readUInt16BE(0) === 0xffd8) {
    let offset = 2
    while (offset < bytes.length - 9) {
      const marker = bytes[offset + 1]
      if (marker >= 0xc0 && marker <= 0xc3) {
        return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)]
      }
      offset += 2 + bytes.readUInt16BE(offset + 2)
    }
  }
  return [800, 600]
}

function upload(bytes, contentType, filename) {
  const hash = randomUUID().replace(/-/g, '').padEnd(40, '0')
  const [width, height] = imageSize(bytes)
  const extension = contentType.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg')
  const path = `${hash}-${width}x${height}.${extension}`
  assets.set(path, {bytes, contentType})
  return store({
    _id: `image-${hash}-${width}x${height}-${extension}`,
    _type: 'sanity.imageAsset',
    assetId: hash,
    originalFilename: filename,
    extension,
    mimeType: contentType,
    size: bytes.length,
    path: `images/mockstudio/test/${path}`,
    url: `https://cdn.sanity.io/images/mockstudio/test/${path}`,
    metadata: {
      dimensions: {width, height, aspectRatio: width / height, _type: 'sanity.imageDimensions'},
    },
  })
}

function readBody(request) {
  return new Promise((resolve) => {
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks)))
  })
}

function listen(request, response, includeResult) {
  response.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-cache'})
  response.write(`event: welcome\ndata: ${JSON.stringify({listenerName: randomUUID()})}\n\n`)
  const send = (event) => {
    const data = includeResult ? event : {...event, result: undefined}
    response.write(`event: mutation\nid: ${event.eventId}\ndata: ${JSON.stringify(data)}\n\n`)
  }
  listeners.add(send)
  const beat = setInterval(() => response.write(':\n\n'), 15000)
  request.on('close', () => {
    listeners.delete(send)
    clearInterval(beat)
  })
}

async function handle(request, response) {
  const url = new URL(request.url, 'http://localhost')
  const path = url.pathname.replace(/^\/(v\d{4}-\d{2}-\d{2}|v1|vX)/, '')
  const reply = (status, body) => {
    response.writeHead(status, {'content-type': 'application/json'})
    response.end(JSON.stringify(body))
  }
  response.setHeader('access-control-allow-origin', request.headers.origin ?? '*')
  response.setHeader('access-control-allow-credentials', 'true')
  response.setHeader(
    'access-control-allow-headers',
    request.headers['access-control-request-headers'] ?? '*',
  )
  response.setHeader('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  if (request.method === 'OPTIONS') return response.writeHead(204).end()

  if (path === '/mock/reset') {
    seed()
    return reply(200, {ok: true})
  }
  if (path === '/mock/documents') return reply(200, [...documents.values()])
  if (path === '/mock/fail-next') {
    const {type, status, message, lostReply} = Object.fromEntries(url.searchParams)
    failNext = {type, status: Number(status), message, lostReply: lostReply === 'true'}
    return reply(200, failNext)
  }
  if (path.startsWith('/images/')) {
    const asset = assets.get(path.split('/').pop())
    if (!asset) return reply(404, {})
    response.writeHead(200, {'content-type': asset.contentType})
    return response.end(asset.bytes)
  }

  if (path.startsWith('/data/query/')) {
    const body = request.method === 'POST' ? JSON.parse(await readBody(request)) : null
    const params =
      body?.params ??
      Object.fromEntries(
        [...url.searchParams]
          .filter(([k]) => k.startsWith('$'))
          .map(([k, v]) => [k.slice(1), JSON.parse(v)]),
      )
    const groq = body?.query ?? url.searchParams.get('query')
    const result = await query(groq, params, url.searchParams.get('perspective'))
    return reply(200, {ms: 1, query: groq, result, syncTags: []})
  }
  if (path.startsWith('/data/doc/')) {
    const ids = decodeURIComponent(path.split('/').pop()).split(',')
    return reply(200, {
      documents: ids.flatMap((id) => documents.get(id) ?? []),
      omitted: ids.filter((id) => !documents.has(id)).map((id) => ({id, reason: 'existence'})),
    })
  }
  if (path.startsWith('/data/listen/')) {
    // Browsers allow six plain HTTP connections per host, and every listener holds one open. Real
    // Sanity avoids that with HTTP/2. Here, each listener is sent to a host name of its own.
    if (!request.headers.host.startsWith('listener-')) {
      const location = `http://listener-${++listenerCount}.localhost:${PORT}${request.url}`
      return response.writeHead(307, {location}).end()
    }
    return listen(request, response, url.searchParams.get('includeResult') === 'true')
  }
  if (path.startsWith('/data/mutate/') || path.startsWith('/data/actions/')) {
    const body = JSON.parse(await readBody(request))
    if (failNext && body.mutations?.some(({create}) => create?._type === failNext.type)) {
      const {status, message, lostReply} = failNext
      failNext = null
      if (lostReply) {
        mutate(body.mutations)
        // Headers first: Chromium sends a request again by itself if the connection closes before them.
        response.writeHead(200, {'content-type': 'application/json', 'content-length': 1000})
        return response.write('{', () => request.socket.destroy())
      }
      return reply(status, {statusCode: status, error: 'Error', message})
    }
    const result = mutate(body.mutations ?? [])
    return reply(result.status, result.body)
  }
  if (path.startsWith('/assets/images/')) {
    const type = request.headers['content-type'] ?? 'image/png'
    return reply(200, {
      document: upload(await readBody(request), type, url.searchParams.get('filename')),
    })
  }
  if (path === '/users/me') return reply(200, user)
  if (path.startsWith('/users/')) return reply(200, [user])
  if (path.includes('/acl'))
    return reply(200, [
      {
        filter: '_id in path("**")',
        permissions: ['create', 'read', 'update', 'delete', 'history', 'editHistory'],
      },
    ])
  if (path === '/auth/providers') return reply(200, {providers: []})
  if (/^\/projects\/[^/]+$/.test(path)) {
    return reply(200, {
      id: 'mockstudio',
      displayName: 'Porter Test Studio',
      members: [],
      features: [],
      metadata: {},
    })
  }
  if (path.endsWith('/datasets')) return reply(200, [{name: 'test', aclMode: 'public'}])
  if (path.endsWith('/features')) return reply(200, [])
  // Without these two, opening the Studio's menu on a narrow screen crashes the Studio.
  if (path.endsWith('/user-applications')) return reply(200, [])
  if (path.endsWith('/grants')) return reply(200, {})

  if (path.startsWith('/data/history/')) return reply(200, {events: [], nextCursor: ''})
  if (path.includes('/keyvalue/')) return reply(200, [])
  if (path === '/ping' || path.startsWith('/data/ping/')) return reply(200, {ok: true})

  if (process.env.MOCK_API_LOG) console.log('unhandled', request.method, request.url)
  return reply(404, {statusCode: 404, error: 'Not Found', message: 'Not part of the mock API'})
}

/** A picture host that, like many real ones, shows its images but does not let scripts copy them. */
createServer((_, response) => {
  response.writeHead(200, {'content-type': 'image/svg+xml'})
  response.end(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="750"><rect width="1200" height="750" fill="#6b7f73"/></svg>',
  )
}).listen(PORT + 1, 'localhost')

createServer((request, response) => {
  handle(request, response).catch((error) => {
    console.error(request.method, decodeURIComponent(request.url).slice(0, 900), error.message)
    response.writeHead(400, {'content-type': 'application/json'})
    response.end(JSON.stringify({statusCode: 400, error: 'Bad Request', message: error.message}))
  })
}).listen(PORT, 'localhost', () => console.log(`Mock Sanity API on http://localhost:${PORT}`))
