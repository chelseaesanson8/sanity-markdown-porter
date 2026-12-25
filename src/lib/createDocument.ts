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

const isConnectionError = ({message = '', isNetworkError}: ClientErrorLike): boolean =>
  Boolean(isNetworkError) || /network|failed to fetch|request error/i.test(message)

export function describeError(cause: unknown, doing: string): ImportError {
  const error = (cause ?? {}) as ClientErrorLike
  const {statusCode, message = String(cause)} = error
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
    return new ImportError(
      'Sanity says this import was already saved.',
      'An earlier try may have gone through, but the document could not be read. Look for it in the Studio.',
    )
  }
  if (statusCode === 413) {
    return new ImportError(`The upload is too large, so ${doing} did not work.`, message)
  }
  if (statusCode === 429 || statusCode === 402) {
    return new ImportError('Sanity is limiting requests for this project right now.', message)
  }
  if (isConnectionError(error)) {
    return new ImportError(
      `The connection to Sanity was lost while ${doing}.`,
      'Check your connection, then try again.',
    )
  }
  return new ImportError(`Something went wrong while ${doing}.`, message)
}

/** Makes the ID for one import. Every try uses the same one, so a retry cannot make a second copy. */
export function createId(): string {
  // randomUUID only exists on https and localhost; a Studio can also run on a local network address.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

export interface CreateOptions {
  client: SanityClient
  /** The published ID, from `createId`. */
  id: string
  built: BuiltDocument
  images: Record<string, ImageState>
  action: ImportAction
  /** Assets that are already uploaded. Kept between tries, so a retry does not upload twice. */
  uploaded: Record<string, string>
  onProgress: (message: string) => void
}

/** What is in Sanity after an import. */
export interface SavedDocument {
  /** The published ID, for drafts too. */
  id: string
  type: string
  isPublished: boolean
  /** True when an earlier try had saved it. It was not changed, and may not be what was asked for. */
  existed: boolean
}

/** Finds what an earlier try saved, even if it has been edited or published since. */
async function findSaved(client: SanityClient, id: string): Promise<SavedDocument | null> {
  const [published, draft] = await client.getDocuments([id, `drafts.${id}`])
  const document = published ?? draft
  return document && {id, type: document._type, isPublished: Boolean(published), existed: true}
}

/**
 * Uploads the images, then creates the document. The reply to an earlier try can get lost after
 * Sanity saved the document, so this looks for it first, and never writes over it.
 */
export async function createDocument(options: CreateOptions): Promise<SavedDocument> {
  const {client, id, built, images, action, uploaded, onProgress} = options
  const isPublished = action === 'publish'
  const saving = isPublished ? 'publishing' : 'creating the draft'

  try {
    const saved = await findSaved(client, id)
    if (saved) return saved
  } catch (cause) {
    throw describeError(cause, 'checking what is already saved')
  }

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

  onProgress(isPublished ? 'Publishing document' : 'Creating draft')
  const document = resolveAssets(built.document, uploaded)
  try {
    await client.create({...document, _id: isPublished ? id : `drafts.${id}`})
  } catch (cause) {
    const {statusCode} = (cause ?? {}) as ClientErrorLike
    // The earlier try can also land between the check above and now.
    const saved = statusCode === 409 && (await findSaved(client, id).catch(() => null))
    if (saved) return saved
    const error = describeError(cause, saving)
    if (isConnectionError((cause ?? {}) as ClientErrorLike)) {
      error.detail = `${error.detail} The document may have been saved anyway. If it was, trying again finds it and does not make a second one.`
    }
    throw error
  }
  return {id, type: document._type, isPublished, existed: false}
}
