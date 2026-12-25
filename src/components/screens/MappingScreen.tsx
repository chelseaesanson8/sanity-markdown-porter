import type {ReactElement} from 'react'

import {cleanImageSource, matchFilesByName} from '../../lib/images'
import type {
  DocumentTypeInfo,
  FieldInfo,
  ImageState,
  ImportAction,
  MappingRow as Row,
} from '../../types'
import type {ImageActions} from '../hooks'
import {FeaturedImageRow} from '../mapping/FeaturedImageRow'
import {FileButton} from '../mapping/ImageControl'
import {ImageRow} from '../mapping/ImageRow'
import {MappingRow} from '../mapping/MappingRow'
import {MappingTable} from '../mapping/MappingTable'
import {Note, PorterButton, ScreenTitle} from '../ui'

interface MappingScreenProps {
  types: DocumentTypeInfo[]
  type: DocumentTypeInfo
  onType: (name: string) => void
  rows: Row[]
  problems: Record<string, string>
  slugText: string
  isSlugTaken: boolean
  lookupError?: string
  bodyImages: ImageState[]
  imageActions: ImageActions
  featured: {field: FieldInfo; image?: ImageState} | null
  onFeatured: (file: File | null) => void
  onTarget: (id: string, target: string | null, ignored: boolean) => void
  onText: (id: string, text: string) => void
  busy: string | null
  defaultAction: ImportAction
  onBack: () => void
  onContinue: (action: ImportAction) => void
}

function describeBodyTarget(field: FieldInfo | undefined): string | undefined {
  if (field?.kind === 'portableText') return 'Converted to rich text.'
  if (field?.kind === 'text') return 'Stored as raw markdown, because this is a plain text field.'
  if (field?.kind === 'string') return 'Stored as one line of plain text. Formatting is lost.'
  return undefined
}

export function MappingScreen(props: MappingScreenProps): ReactElement {
  const {types, type, rows, problems, bodyImages, imageActions, featured, busy, defaultAction} =
    props
  const {images} = imageActions
  const fieldOf = (row: Row) => type.fields.find(({name}) => name === row.target)
  const bodyField = rows.filter(({source}) => source === 'body').map(fieldOf)[0]

  const imageOf = (row: Row): ImageState | undefined =>
    fieldOf(row)?.kind === 'image' && !row.ignored ? images[cleanImageSource(row.text)] : undefined
  const isWaiting = (image?: ImageState) =>
    image?.status === 'needs-file' || image?.status === 'blocked'
  const reviewCount =
    rows.filter(
      (row) =>
        !row.ignored &&
        (!row.target || problems[row.id] || row.match === 'fuzzy' || isWaiting(imageOf(row))),
    ).length + bodyImages.filter(isWaiting).length
  const waitingLocal = Object.values(images).filter(isWaiting)

  const hintFor = (row: Row): string | undefined => {
    if (row.source === 'body') return describeBodyTarget(fieldOf(row))
    if (row.source === 'slug' && props.isSlugTaken) {
      return `Another ${type.title} already uses this slug. Change it to keep links apart.`
    }
    return undefined
  }

  const textFor = (row: Row): string => {
    if (row.source === 'slug') return props.slugText
    return row.source === 'body' ? String(row.value) : row.text
  }

  const actions: {action: ImportAction; text: string}[] = [
    {action: 'publish', text: 'Publish'},
    {action: 'draft', text: 'Import as draft'},
  ]
  if (defaultAction === 'publish') actions.reverse()

  return (
    <>
      <div className="mdp-content">
        <div className="mdp-stack">
          <ScreenTitle lede="Each part of your file is matched to a field. Correct anything that is not right.">
            Map the fields
          </ScreenTitle>

          <div className="mdp-type">
            <label className="mdp-label" htmlFor="mdp-type">
              Document type
            </label>
            <select
              className="mdp-field"
              id="mdp-type"
              onChange={(event) => props.onType(event.currentTarget.value)}
              value={type.name}
            >
              {types.map(({name, title}) => (
                <option key={name} value={name}>
                  {title}
                </option>
              ))}
            </select>
            {types.length > 1 && (
              <p className="mdp-small">Changing the type matches the fields again.</p>
            )}
          </div>

          <div aria-live="polite">
            {reviewCount > 0 ? (
              <Note
                title={`${reviewCount} ${reviewCount === 1 ? 'row needs' : 'rows need'} your review.`}
                tone="review"
              >
                <p>Rows you leave as they are will be listed as not imported on the next screen.</p>
              </Note>
            ) : (
              <Note title="Everything is matched." tone="good" />
            )}
          </div>
          {props.lookupError && (
            <Note title="Linked documents could not be looked up." tone="error">
              <pre>{props.lookupError}</pre>
            </Note>
          )}
          {waitingLocal.length > 1 && (
            <div className="mdp-row">
              <FileButton
                multiple
                onFiles={(files) =>
                  matchFilesByName(files, waitingLocal).forEach(({src, file}) =>
                    imageActions.addFile(src, file),
                  )
                }
                text="Add several images"
              />
              <span className="mdp-small">Files are matched to the rows below by name.</span>
            </div>
          )}

          <MappingTable
            fields={rows.map((row) => (
              <MappingRow
                fields={type.fields}
                hint={hintFor(row)}
                image={imageOf(row)}
                imageActions={imageActions}
                key={row.id}
                onTarget={props.onTarget}
                onText={props.onText}
                problem={problems[row.id]}
                row={row}
                text={textFor(row)}
              />
            ))}
            images={
              <>
                {bodyImages.map((image) => (
                  <ImageRow
                    actions={imageActions}
                    bodyTitle={bodyField?.title ?? 'the body'}
                    image={image}
                    key={image.src}
                  />
                ))}
                {featured && (
                  <FeaturedImageRow
                    actions={imageActions}
                    field={featured.field}
                    image={featured.image}
                    onAdd={props.onFeatured}
                    onRemove={() => props.onFeatured(null)}
                  />
                )}
              </>
            }
          />
        </div>
      </div>
      <div className="mdp-foot">
        <PorterButton onClick={props.onBack} text="Back" />
        <div className="mdp-actions">
          {busy && (
            <span className="mdp-small" role="status">
              {busy}
            </span>
          )}
          {actions.map(({action, text}) => (
            <PorterButton
              disabled={Boolean(busy)}
              key={action}
              onClick={() => props.onContinue(action)}
              primary={action === defaultAction}
              text={text}
            />
          ))}
        </div>
      </div>
    </>
  )
}
