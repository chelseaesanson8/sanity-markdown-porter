import type {SanityClient} from 'sanity'

import type {ImageState, ImportAction} from '../types'
import {type BuiltDocument, resolveAssets} from './buildDocument'
import {uploadImage} from './uploadImage'

/** An import failure, worded for the editor. */
export class ImportError extends Error {
  detail?: string
  constructor(message: string, detail?: string) {
    super(message)
    this.name = 'ImportError'
    this.detail = detail
  }
}

interface ClientErrorLike {
  statusCode?: number
  message?: string
  isNetworkError?: boolean
}

export function describeError(cause: unknown, doing: string): ImportError {
  const {statusCode, message = String(cause), isNetworkError} = (cause ?? {}) as ClientErrorLike
  if (statusCode === 401) {
    return new ImportError(
      `You are signed out, so ${doing} did not work.`,
      'Sign in to the Studio in another tab, then try again. Your mapping is still here.',
    )
  }
  if (statusCode === 403) {
    return new ImportError(
      `Your role does not allow ${doing}.`,
      `Ask a project administrator for access, or import as a draft if you tried to publish. Sanity said: ${message}`,
    )
  }
  if (statusCode === 409) {
    return new ImportError('A document with this ID already exists.', 'Try again to use a new ID.')
  }
  if (statusCode === 413) {
    return new ImportError(`The upload is too large, so ${doing} did not work.`, message)
  }
  if (statusCode === 429 || statusCode === 402) {
    return new ImportError('Sanity is limiting requests for this project right now.', message)
  }
  if (isNetworkError || /network|failed to fetch|request error/i.test(message)) {
    return new ImportError(
      `Sanity could not be reached, so ${doing} did not work.`,
      'Check your connection, then try again. Nothing was created.',
    )
  }
  return new ImportError(`Something went wrong while ${doing}.`, message)
}

function createId(): string {
  // randomUUID only exists on https and localhost; a Studio can also run on a local network address.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

export interface CreateOptions {
  client: SanityClient
  built: BuiltDocument
  images: Record<string, ImageState>
  action: ImportAction
  /** Assets that are already uploaded. Kept between tries, so a retry does not upload twice. */
  uploaded: Record<string, string>
  onProgress: (message: string) => void
}

/** Uploads the images, then creates the document. Returns its published id. */
export async function createDocument(options: CreateOptions): Promise<string> {
  const {client, built, images, action, uploaded, onProgress} = options

  const waiting = built.uploads.filter((src) => !uploaded[src])
  for (const [index, src] of waiting.entries()) {
    onProgress(`Uploading image ${index + 1} of ${waiting.length}`)
    try {
      uploaded[src] = await uploadImage(client, images[src])
    } catch (cause) {
      const error = describeError(cause, `uploading ${images[src].fileName}`)
      throw new ImportError(
        error.message,
        [error.detail, 'You can go back and leave this image out.'].filter(Boolean).join(' '),
      )
    }
  }

  onProgress(action === 'publish' ? 'Publishing document' : 'Creating draft')
  const id = createId()
  try {
    await client.create({
      ...resolveAssets(built.document, uploaded),
      _id: action === 'publish' ? id : `drafts.${id}`,
    })
  } catch (cause) {
    throw describeError(cause, action === 'publish' ? 'publishing' : 'creating the draft')
  }
  return id
}
