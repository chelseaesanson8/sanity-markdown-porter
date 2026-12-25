import type {SanityClient} from 'sanity'

import type {ImageState} from '../types'

/** Uploads one image to the dataset's assets and returns the asset id. */
export async function uploadImage(client: SanityClient, image: ImageState): Promise<string> {
  if (!image.file) throw new Error(`No file for ${image.fileName}`)
  const asset = await client.assets.upload('image', image.file, {filename: image.fileName})
  return asset._id
}
