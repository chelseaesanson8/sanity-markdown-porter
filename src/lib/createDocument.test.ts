import type {SanityClient} from 'sanity'
import {expect, test, vi} from 'vitest'

import type {ImageState} from '../types'
import type {BuiltDocument} from './buildDocument'
import {createDocument, describeError} from './createDocument'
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

function fakeClient(create = vi.fn(async (doc: unknown) => doc)) {
  const upload = vi.fn(async () => ({_id: 'image-abc'}))
  return {create, upload, client: {create, assets: {upload}} as unknown as SanityClient}
}

test('uploads images, then creates a draft that uses them', async () => {
  const {client, create, upload} = fakeClient()
  const progress: string[] = []
  const id = await createDocument({
    client,
    built,
    images,
    action: 'draft',
    uploaded: {},
    onProgress: (step) => progress.push(step),
  })
  expect(upload).toHaveBeenCalledWith('image', images['a.png'].file, {filename: 'a.png'})
  expect(create).toHaveBeenCalledWith({
    _id: `drafts.${id}`,
    _type: 'post',
    image: {asset: {_ref: 'image-abc'}},
  })
  expect(progress).toEqual(['Uploading image 1 of 1', 'Creating draft'])
})

test('publishing writes the published id only', async () => {
  const {client, create} = fakeClient()
  const id = await createDocument({
    client,
    built,
    images,
    action: 'publish',
    uploaded: {},
    onProgress: vi.fn(),
  })
  expect(create).toHaveBeenCalledTimes(1)
  expect(create.mock.calls[0][0]).toMatchObject({_id: id})
  expect(id).not.toContain('drafts.')
})

test('a retry does not upload images again', async () => {
  const create = vi.fn(async (doc: unknown) => doc)
  create.mockRejectedValueOnce({statusCode: 403, message: 'Insufficient permissions'})
  const {client, upload} = fakeClient(create)
  const options = {
    client,
    built,
    images,
    action: 'draft' as const,
    uploaded: {},
    onProgress: vi.fn(),
  }
  await expect(createDocument(options)).rejects.toThrow(
    'Your role does not allow creating the draft.',
  )
  await expect(createDocument(options)).resolves.toBeTruthy()
  expect(upload).toHaveBeenCalledTimes(1)
})

test('explains common failures', () => {
  expect(describeError({statusCode: 401}, 'publishing').message).toMatch(/signed out/)
  expect(describeError(new TypeError('Failed to fetch'), 'publishing').message).toMatch(
    /could not be reached/,
  )
  expect(describeError(new Error('Odd'), 'publishing').detail).toBe('Odd')
})
