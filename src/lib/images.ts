import type {ImageState} from '../types'
import {stripWikiLink} from './coerceValue'

/** Normalises an image address from frontmatter: wiki links, markdown images and plain paths. */
export function cleanImageSource(text: string): string {
  const markdown = /^!\[[^\]]*\]\(<?([^>)]+)>?\)$/.exec(text.trim())
  return markdown ? markdown[1].trim() : stripWikiLink(text)
}

export function isRemote(src: string): boolean {
  return /^(https?:)?\/\//i.test(src) || /^data:image\//i.test(src)
}

export function readableFileName(src: string): string {
  if (src.startsWith('data:')) return 'embedded-image'
  const last = src.split(/[?#]/)[0].split(/[/\\]/).filter(Boolean).pop() ?? src
  try {
    return decodeURIComponent(last)
  } catch {
    return last
  }
}

export function initialImage(src: string, uses: number, alt?: string): ImageState {
  const remote = isRemote(src)
  return {
    src,
    alt,
    uses,
    kind: remote ? 'remote' : 'local',
    status: remote ? 'checking' : 'needs-file',
    fileName: readableFileName(src),
    previewUrl: remote ? src : undefined,
  }
}

/** Pairs picked files with the local images that are still waiting, by file name. */
export function matchFilesByName(files: File[], images: ImageState[]): {src: string; file: File}[] {
  return images
    .filter((image) => image.status === 'needs-file' || image.status === 'blocked')
    .flatMap((image) => {
      const file = files.find((item) => item.name.toLowerCase() === image.fileName.toLowerCase())
      return file ? [{src: image.src, file}] : []
    })
}

export type FetchedImage = {ok: true; blob: Blob} | {ok: false; message: string}

export function checkImageFile(file: Blob): string | null {
  if (!file.type.startsWith('image/'))
    return 'That file is not an image. Choose a PNG, JPG, WebP, GIF or SVG.'
  if (file.size === 0) return 'That image file is empty.'
  return null
}

/** An <img> may show a picture that scripts are not allowed to read. That is how CORS looks. */
function canDisplay(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image()
    const timer = setTimeout(() => resolve(false), 8000)
    const finish = (result: boolean) => {
      clearTimeout(timer)
      resolve(result)
    }
    image.onload = () => finish(true)
    image.onerror = () => finish(false)
    image.referrerPolicy = 'no-referrer'
    image.src = src
  })
}

/** Downloads a remote image, or explains why the browser could not. */
export async function fetchImage(src: string, signal?: AbortSignal): Promise<FetchedImage> {
  const url = src.startsWith('//') ? `https:${src}` : src
  const {hostname} = src.startsWith('data:') ? {hostname: ''} : new URL(url)
  let response: Response
  try {
    response = await fetch(url, {signal, credentials: 'omit', referrerPolicy: 'no-referrer'})
  } catch (cause) {
    if (signal?.aborted) throw cause
    return {
      ok: false,
      message: (await canDisplay(url))
        ? `${hostname} does not let other sites copy its images (a CORS rule). Save the image to your computer, then upload it here.`
        : `The image could not be reached at ${hostname}. Check the address, or upload the image here.`,
    }
  }
  if (!response.ok) {
    return {
      ok: false,
      message: `${hostname} answered with an error (${response.status}), so the image was not copied. Upload it here instead.`,
    }
  }
  const blob = await response.blob()
  if (!blob.type.startsWith('image/')) {
    return {ok: false, message: 'That address is not an image file. Upload the image here instead.'}
  }
  return {ok: true, blob}
}
