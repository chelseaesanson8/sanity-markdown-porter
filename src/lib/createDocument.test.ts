import type {SanityClient} from 'sanity'
import {describe, expect, test, vi} from 'vitest'

import type {ImageState} from '../types'
import type {BuiltDocument} from './buildDocument'
import {createDocument, type CreateOptions, describeError} from './createDocument'
import {initialImage} from './images'

const built: BuiltDocument = {
  document: {_type: 'post', image: {asset: {_ref: 'pending-upload:a.png'}}},
  problems: {},
  notices: [],
  uploads: ['a.png'],
}
const images: Record<string, ImageState> = {
  'a.png': {...initialImage('a.png', 1), status: 'ready', file: new Blob(['x'])},
}

type Doc = {_id: string; _type: string; [key: string]: unknown}

/** A dataset in memory. Like Sanity, it refuses to create an ID that is already in use. */
function fakeSanity() {
  const documents = new Map<string, Doc>()
  const save = async (doc: Doc) => {
    if (documents.has(doc._id)) throw Object.assign(new Error('Already exists'), {statusCode: 409})
    documents.set(doc._id, doc)
    return doc
  }
  const create = vi.fn(save)
  const upload = vi.fn(async () => ({_id: 'image-abc'}))
  const getDocuments = vi.fn(async (ids: string[]) => ids.map((id) => documents.get(id) ?? null))
  /** Saves the next document, but the answer never arrives. */
  const loseReply = () =>
    create.mockImplementationOnce(async (doc) => {
      await save(doc)
      throw new TypeError('Failed to fetch')
    })
  const client = {create, getDocuments, assets: {upload}} as unknown as SanityClient
  return {documents, create, upload, getDocuments, loseReply, client}
}

const optionsFor = (client: SanityClient, more: Partial<CreateOptions> = {}): CreateOptions => ({
  client,
  id: 'one',
  built,
  images,
  action: 'draft',
  uploaded: {},
  onProgress: vi.fn(),
  ...more,
})

test('uploads images, then creates a draft that uses them', async () => {
  const {client, documents, upload} = fakeSanity()
  const progress: string[] = []
  const saved = await createDocument(
    optionsFor(client, {onProgress: (step) => progress.push(step)}),
  )
  expect(saved).toEqual({id: 'one', type: 'post', isPublished: false, existed: false})
  expect(upload).toHaveBeenCalledWith('image', images['a.png'].file, {filename: 'a.png'})
  expect([...documents.values()]).toEqual([
    {_id: 'drafts.one', _type: 'post', image: {asset: {_ref: 'image-abc'}}},
  ])
  expect(progress.slice(-2)).toEqual(['Uploading image 1 of 1', 'Creating draft'])
})

test('publishing writes the published id only', async () => {
  const {client, documents} = fakeSanity()
  const saved = await createDocument(optionsFor(client, {action: 'publish'}))
  expect(saved).toEqual({id: 'one', type: 'post', isPublished: true, existed: false})
  expect([...documents.keys()]).toEqual(['one'])
})

test('a retry does not upload images again', async () => {
  const {client, create, upload} = fakeSanity()
  create.mockRejectedValueOnce({statusCode: 403, message: 'Insufficient permissions'})
  const options = optionsFor(client)
  await expect(createDocument(options)).rejects.toThrow(
    'Your role does not allow creating the draft.',
  )
  await expect(createDocument(options)).resolves.toMatchObject({existed: false})
  expect(upload).toHaveBeenCalledTimes(1)
})

describe('when the document was saved but the reply was lost', () => {
  test.each(['draft', 'publish'] as const)('a second %s keeps the first one', async (action) => {
    const {client, documents, loseReply} = fakeSanity()
    const options = optionsFor(client, {action})
    loseReply()
    await expect(createDocument(options)).rejects.toThrow()

    const [key] = documents.keys()
    const edited = {...documents.get(key)!, title: 'Edited in between'}
    documents.set(key, edited)

    await expect(createDocument(options)).resolves.toEqual({
      id: 'one',
      type: 'post',
      isPublished: action === 'publish',
      existed: true,
    })
    expect([...documents.values()]).toEqual([edited])
  })

  test('publishing after a saved draft reports the draft', async () => {
    const {client, documents, loseReply} = fakeSanity()
    loseReply()
    await expect(createDocument(optionsFor(client))).rejects.toThrow()
    await expect(createDocument(optionsFor(client, {action: 'publish'}))).resolves.toMatchObject({
      isPublished: false,
      existed: true,
    })
    expect([...documents.keys()]).toEqual(['drafts.one'])
  })

  test('a draft that was published in between is not drafted again', async () => {
    const {client, documents, upload} = fakeSanity()
    documents.set('one', {_id: 'one', _type: 'article'})
    await expect(createDocument(optionsFor(client))).resolves.toEqual({
      id: 'one',
      type: 'article',
      isPublished: true,
      existed: true,
    })
    expect([...documents.keys()]).toEqual(['one'])
    expect(upload).not.toHaveBeenCalled()
  })

  test('a save that lands after the check is found too', async () => {
    const {client, documents, getDocuments} = fakeSanity()
    documents.set('drafts.one', {_id: 'drafts.one', _type: 'post', title: 'First'})
    getDocuments.mockResolvedValueOnce([null, null])
    await expect(createDocument(optionsFor(client))).resolves.toMatchObject({existed: true})
    expect(documents.get('drafts.one')).toMatchObject({title: 'First'})
  })

  test('says so when the saved document cannot be read', async () => {
    const {client, documents, getDocuments} = fakeSanity()
    documents.set('drafts.one', {_id: 'drafts.one', _type: 'post'})
    getDocuments.mockResolvedValue([null, null])
    await expect(createDocument(optionsFor(client))).rejects.toMatchObject({
      message: 'Sanity says this import was already saved.',
      detail: expect.stringMatching(/Look for it in the Studio/),
    })
  })
})

test('a lost connection is not reported as nothing created', async () => {
  const {client, loseReply} = fakeSanity()
  loseReply()
  const error = await createDocument(optionsFor(client)).catch((cause) => cause)
  expect(error.message).toBe('The connection to Sanity was lost while creating the draft.')
  expect(error.detail).toMatch(/may have been saved/)
  expect(error.detail).not.toMatch(/nothing was created/i)
})

test('explains common failures', () => {
  expect(describeError({statusCode: 401}, 'publishing').message).toMatch(/signed out/)
  expect(describeError(new TypeError('Failed to fetch'), 'publishing').message).toMatch(
    /connection to Sanity was lost/,
  )
  expect(describeError(new Error('Odd'), 'publishing').detail).toBe('Odd')
})
