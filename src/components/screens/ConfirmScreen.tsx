import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {Spinner} from '@sanity/ui'
import {type ReactElement, useEffect, useState} from 'react'
import {
  type SanityDocument,
  useCurrentUser,
  useWorkspace,
  validateDocument,
  type ValidationMarker,
} from 'sanity'
import {useIntentLink} from 'sanity/router'

import {findTitleField} from '../../lib/autoMapper'
import {type BuiltDocument, PENDING_ASSET, resolveAssets} from '../../lib/buildDocument'
import type {ImportError, SavedDocument} from '../../lib/createDocument'
import type {
  DocumentTypeInfo,
  FieldInfo,
  ImageState,
  ImportAction,
  PortableBlock,
} from '../../types'
import {PortableBody} from '../PortableBody'
import {Note, NoticeList, PorterButton, ScreenTitle} from '../ui'

export type ImportState =
  | {status: 'idle'}
  | {status: 'working'; message: string}
  | {status: 'failed'; error: ImportError}
  | {status: 'done'; saved: SavedDocument}

interface ConfirmScreenProps {
  built: BuiltDocument
  type: DocumentTypeInfo
  types: DocumentTypeInfo[]
  images: Record<string, ImageState>
  action: ImportAction
  importId: string
  /** Titles of linked documents, by id. */
  referenceNames: Record<string, string>
  state: ImportState
  onBack: () => void
  onConfirm: () => void
  onRestart: () => void
}

interface Issue {
  level: 'error' | 'warning'
  message: string
}

const UNCHECKED: Issue = {
  level: 'warning',
  message: 'The document could not be checked against your schema. Check it in the editor.',
}

/**
 * Sanity validates in idle callbacks, and Chromium can stop running those after a click until
 * something else happens on the page. Drawing frames while we wait keeps them coming. Resolves to
 * null when validation takes too long.
 */
async function finishValidation<T>(validation: Promise<T>): Promise<T | null> {
  let frame = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const draw = () => {
    frame = requestAnimationFrame(draw)
  }
  draw()
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), 15000)
  })
  try {
    return await Promise.race([validation, timeout])
  } finally {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }
}

/** Runs the Studio's own validation on the document before it exists. Null while it runs. */
function useValidation(
  built: BuiltDocument,
  type: DocumentTypeInfo,
  importId: string,
): Issue[] | null {
  const workspace = useWorkspace()
  const currentUser = useCurrentUser()
  const [issues, setIssues] = useState<{built: BuiltDocument; issues: Issue[]} | null>(null)

  useEffect(() => {
    let cancelled = false
    const assetIds = Object.fromEntries(
      built.uploads.map((src, index) => [src, `image-${String(index).padStart(40, '0')}-1x1-png`]),
    )
    const now = new Date().toISOString()
    const document: SanityDocument = {
      ...resolveAssets(built.document, assetIds),
      // The real ID, so a slug saved by an earlier try of this import does not count as taken.
      _id: `drafts.${importId}`,
      _rev: 'preview',
      _createdAt: now,
      _updatedAt: now,
    }
    const validation = validateDocument({
      document,
      workspace,
      currentUser,
      environment: 'studio',
      // Links were looked up already, and the images are not uploaded yet.
      getDocumentExists: async () => true,
    })
    const toIssue = ({level, message, path}: ValidationMarker): Issue => {
      const field = type.fields.find(({name}) => name === path[0])
      return {
        level: level === 'error' ? 'error' : 'warning',
        message: field ? `${field.title}: ${message}` : message,
      }
    }
    finishValidation(validation)
      .then((markers) =>
        markers ? markers.filter(({level}) => level !== 'info').map(toIssue) : [UNCHECKED],
      )
      .catch(() => [UNCHECKED])
      .then((next) => {
        if (!cancelled) setIssues({built, issues: next})
      })
    return () => {
      cancelled = true
    }
  }, [built, type, importId, workspace, currentUser])

  return issues?.built === built ? issues.issues : null
}

function formatValue(value: unknown, field: FieldInfo, names: Record<string, string>): string {
  if (Array.isArray(value)) return value.map((item) => formatValue(item, field, names)).join(', ')
  if (typeof value === 'object' && value !== null) {
    const {current, _ref: ref} = value as {current?: string; _ref?: string}
    return current ?? (ref ? (names[ref] ?? ref) : '')
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (field.kind === 'datetime') {
    return new Date(String(value)).toLocaleString(undefined, {
      dateStyle: 'long',
      timeStyle: 'short',
    })
  }
  return field.list?.find((item) => item.value === value)?.title ?? String(value)
}

function DocumentPreview(
  props: Pick<ConfirmScreenProps, 'built' | 'type' | 'images' | 'referenceNames'>,
): ReactElement {
  const {built, type, images, referenceNames} = props
  const {document} = built
  const filled = type.fields.filter(({name}) => document[name] !== undefined)
  const titleField = findTitleField(filled)
  const pictures = filled.filter(({kind}) => kind === 'image')
  const rich = filled.filter(({kind}) => kind === 'portableText')
  const long = filled.filter(
    (field) => field.kind === 'text' && String(document[field.name]).length > 400,
  )
  const facts = filled.filter(
    (field) => field !== titleField && ![...pictures, ...rich, ...long].includes(field),
  )
  return (
    <article className="mdp-panel">
      <div className="mdp-stack">
        {pictures.map(({name, title}) => {
          const {asset} = document[name] as {asset: {_ref: string}}
          const image = images[asset._ref.replace(PENDING_ASSET, '')]
          return image?.previewUrl ? (
            <img
              alt={title}
              className="mdp-hero"
              key={name}
              referrerPolicy="no-referrer"
              src={image.previewUrl}
            />
          ) : null
        })}
        <div className="mdp-doc-title">
          {titleField ? String(document[titleField.name]) : 'Untitled'}
        </div>
        {facts.length > 0 && (
          <dl className="mdp-facts">
            {facts.map((field) => (
              <div key={field.name}>
                <dt>{field.title}</dt>
                <dd>{formatValue(document[field.name], field, referenceNames)}</dd>
              </div>
            ))}
          </dl>
        )}
        {long.map(({name, title}) => (
          <section className="mdp-body" key={name}>
            <h2>{title}</h2>
            <p>{String(document[name])}</p>
          </section>
        ))}
        {rich.map(({name, body}) => (
          <PortableBody
            blocks={document[name] as PortableBlock[]}
            images={images}
            key={name}
            shape={body}
          />
        ))}
      </div>
    </article>
  )
}

function Done(props: {
  saved: SavedDocument
  types: DocumentTypeInfo[]
  onRestart: () => void
}): ReactElement {
  const {saved, types, onRestart} = props
  const {id, type, isPublished, existed} = saved
  const {onClick, href} = useIntentLink({intent: 'edit', params: {id, type}})
  const title = types.find(({name}) => name === type)?.title ?? type
  const already = existed ? 'was already ' : ''
  return (
    <div className="mdp-content">
      <div className="mdp-done">
        <span className="mdp-done-mark">
          <CheckmarkIcon />
        </span>
        <ScreenTitle
          lede={
            isPublished
              ? 'It is live in your dataset now. You can keep editing it like any other document.'
              : 'Only people with access to this Studio can see it. Publish it from the editor when it is ready.'
          }
        >
          {isPublished ? `${title} ${already}published` : `${title} draft ${already}created`}
        </ScreenTitle>
        {existed && (
          <Note title="An earlier try had already saved it." tone="review">
            <p>
              No second copy was made, and the document was left as it is. Anything you changed here
              after that try is not in it.
            </p>
          </Note>
        )}
        <div className="mdp-row">
          <PorterButton onClick={onRestart} text="Import another file" />
          <a className="mdp-link-button" href={href} onClick={onClick}>
            Open in the editor
          </a>
        </div>
      </div>
    </div>
  )
}

export function ConfirmScreen(props: ConfirmScreenProps): ReactElement {
  const {built, type, types, action, importId, state, onBack, onConfirm, onRestart} = props
  const issues = useValidation(built, type, importId)
  if (state.status === 'done') {
    return <Done onRestart={onRestart} saved={state.saved} types={types} />
  }

  const isPublish = action === 'publish'
  const isWorking = state.status === 'working'
  const errors = issues?.filter(({level}) => level === 'error') ?? []
  const isBlocked = isPublish && errors.length > 0
  const {uploads, notices} = built
  const imageCount = `${uploads.length} ${uploads.length === 1 ? 'image' : 'images'}`
  const plan = [
    isPublish
      ? `A published ${type.title} will be created.`
      : `A draft ${type.title} will be created.`,
    uploads.length > 0 && `${imageCount} will be uploaded to Sanity.`,
  ].filter(Boolean)

  return (
    <>
      <div className="mdp-content">
        <div className="mdp-stack">
          <ScreenTitle lede={plan.join(' ')}>Confirm the import</ScreenTitle>
          {state.status === 'failed' && (
            <Note title={state.error.message} tone="error">
              {state.error.detail && <p>{state.error.detail}</p>}
            </Note>
          )}
          <div className="mdp-split" data-wide="left">
            <DocumentPreview {...props} />
            <aside aria-label="Import summary" className="mdp-stack" data-gap="small">
              {issues && issues.length > 0 && (
                <Note
                  title={isBlocked ? 'Fix these to publish' : 'To fix before publishing'}
                  tone={isBlocked ? 'error' : 'review'}
                >
                  <ul>
                    {Array.from(new Set(issues.map(({message}) => message)), (message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                  {isBlocked && <p>Go back to correct them, or import as a draft.</p>}
                </Note>
              )}
              <NoticeList notices={notices} />
            </aside>
          </div>
        </div>
      </div>
      <div className="mdp-foot">
        <PorterButton disabled={isWorking} onClick={onBack} text="Back" />
        <div className="mdp-actions">
          {isWorking && (
            <span className="mdp-row mdp-small" role="status">
              <Spinner size={1} /> {state.message}
            </span>
          )}
          {isPublish && !issues && (
            <span className="mdp-small" role="status">
              Checking against your schema…
            </span>
          )}
          <PorterButton
            disabled={isWorking || isBlocked || (isPublish && !issues)}
            onClick={onConfirm}
            primary
            text={isPublish ? 'Confirm and publish' : 'Confirm and create draft'}
          />
        </div>
      </div>
    </>
  )
}
