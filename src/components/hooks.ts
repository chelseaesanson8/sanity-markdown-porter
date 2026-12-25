import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import type {SanityClient} from 'sanity'

import type {ReferenceLookup} from '../lib/coerceValue'
import {checkImageFile, fetchImage, initialImage} from '../lib/images'
import type {FoundImage} from '../lib/toPortableText'
import type {ImageState} from '../types'

type ImageChange = Partial<
  Pick<ImageState, 'status' | 'message' | 'file' | 'fileName' | 'previewUrl'>
>

export interface ImageActions {
  images: Record<string, ImageState>
  addFile: (src: string, file: File) => void
  leaveOut: (src: string) => void
  include: (src: string) => void
  reset: () => void
}

/** Keeps track of every image in use. Remote ones are downloaded early, so problems show in time. */
export function useImages(sources: FoundImage[]): ImageActions {
  const [changes, setChanges] = useState<Record<string, ImageChange>>({})
  const started = useRef(new Set<string>())
  const objectUrls = useRef<string[]>([])

  const images = useMemo(
    () =>
      Object.fromEntries(
        sources.map(({src, uses, alt}) => [
          src,
          {...initialImage(src, uses, alt), ...changes[src]},
        ]),
      ),
    [sources, changes],
  )

  const change = useCallback((src: string, next: ImageChange) => {
    setChanges((current) => ({...current, [src]: {...current[src], ...next}}))
  }, [])

  useEffect(() => {
    for (const {src, status} of Object.values(images)) {
      if (status !== 'checking' || started.current.has(src)) continue
      started.current.add(src)
      fetchImage(src)
        .catch((cause) => ({ok: false as const, message: String(cause)}))
        .then((result) => {
          setChanges((current) => {
            // The editor may have uploaded or skipped the image in the meantime.
            if (current[src]?.status) return current
            const next: ImageChange = result.ok
              ? {status: 'ready', file: result.blob}
              : {status: 'blocked', message: result.message}
            return {...current, [src]: next}
          })
        })
    }
  }, [images])

  const releaseUrls = useCallback(() => {
    objectUrls.current.forEach((url) => URL.revokeObjectURL(url))
    objectUrls.current = []
  }, [])
  useEffect(() => releaseUrls, [releaseUrls])

  const addFile = useCallback(
    (src: string, file: File) => {
      const message = checkImageFile(file)
      if (message) {
        change(src, {status: 'blocked', message})
        return
      }
      const previewUrl = URL.createObjectURL(file)
      objectUrls.current.push(previewUrl)
      change(src, {status: 'ready', file, fileName: file.name, previewUrl, message: undefined})
    },
    [change],
  )
  const leaveOut = useCallback((src: string) => change(src, {status: 'ignored'}), [change])
  const include = useCallback((src: string) => {
    setChanges((current) => {
      const before = current[src]
      if (before?.file) return {...current, [src]: {...before, status: 'ready'}}
      // Start over: fetch a remote image again, or ask for the local file again.
      started.current.delete(src)
      return Object.fromEntries(Object.entries(current).filter(([key]) => key !== src))
    })
  }, [])
  const reset = useCallback(() => {
    releaseUrls()
    started.current.clear()
    setChanges({})
  }, [releaseUrls])

  return {images, addFile, leaveOut, include, reset}
}

const referenceKey = (types: string[], name: string): string =>
  `${types.join(',')}|${name.toLowerCase()}`

interface Named {
  _id: string
  title?: string
  name?: string
  slug?: string
}

const REFERENCE_QUERY = `*[_type in $types && !(_id in path("drafts.**")) && (lower(title) in $names || lower(name) in $names || slug.current in $names)]{_id, title, name, "slug": slug.current}`

async function findReferences(
  client: SanityClient,
  types: string[],
  names: string[],
): Promise<Record<string, string | null>> {
  const lower = names.map((name) => name.toLowerCase())
  const documents = await client.fetch<Named[]>(REFERENCE_QUERY, {types, names: lower})
  const idFor = (wanted: string): string | null => {
    const isNamed = ({title, name, slug}: Named) =>
      [title, name, slug].some((label) => label?.toLowerCase() === wanted)
    return documents.find(isNamed)?._id ?? null
  }
  return Object.fromEntries(lower.map((name) => [referenceKey(types, name), idFor(name)]))
}

/** Finds published documents by title, name or slug, such as the category called "Design". */
export function useReferences(
  client: SanityClient,
  wanted: {types: string[]; names: string[]}[],
): {lookup: ReferenceLookup; isLoading: boolean; error?: string} {
  const [found, setFound] = useState<Record<string, string | null>>({})
  const [error, setError] = useState<string>()

  const missing = useMemo(
    () =>
      wanted
        .map(({types, names}) => ({
          types,
          names: names.filter((name) => !(referenceKey(types, name) in found)),
        }))
        .filter(({names}) => names.length > 0),
    [wanted, found],
  )

  useEffect(() => {
    if (missing.length === 0) return undefined
    let cancelled = false
    const load = async () => {
      let next: Record<string, string | null> = {}
      let message: string | undefined
      try {
        const results = await Promise.all(
          missing.map(({types, names}) => findReferences(client, types, names)),
        )
        next = Object.assign({}, ...results)
      } catch (cause) {
        message = cause instanceof Error ? cause.message : String(cause)
        const keys = missing.flatMap(({types, names}) =>
          names.map((name) => referenceKey(types, name)),
        )
        next = Object.fromEntries(keys.map((key) => [key, null]))
      }
      if (cancelled) return
      setError(message)
      setFound((current) => ({...current, ...next}))
    }
    const timer = setTimeout(load, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [client, missing])

  const lookup = useCallback<ReferenceLookup>(
    (types, name) => found[referenceKey(types, name)],
    [found],
  )
  return {lookup, isLoading: missing.length > 0, error}
}

/** Whether another document of this type already uses the slug. This import's own does not count. */
export function useSlugTaken(
  client: SanityClient,
  typeName: string | undefined,
  field: string | undefined,
  slug: string,
  importId: string,
): boolean {
  const [taken, setTaken] = useState<string | null>(null)
  useEffect(() => {
    if (!typeName || !field || !slug) return undefined
    let cancelled = false
    const timer = setTimeout(() => {
      client
        .fetch<number>(
          `count(*[_type == $type && @[${JSON.stringify(field)}].current == $slug && !(_id in $own)])`,
          {type: typeName, slug, own: [importId, `drafts.${importId}`]},
          {perspective: 'raw'},
        )
        .then((count) => {
          if (!cancelled) setTaken(count > 0 ? slug : null)
        })
        // Only a hint. The Studio's own slug check still runs in the editor.
        .catch(() => undefined)
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [client, typeName, field, slug, importId])
  return slug !== '' && taken === slug
}
