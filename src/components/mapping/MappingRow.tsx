import type {ReactElement} from 'react'

import {isBodyField} from '../../lib/autoMapper'
import type {FieldInfo, ImageState, MappingRow as Row, RowStatus} from '../../types'
import type {ImageActions} from '../hooks'
import {ImageControl} from './ImageControl'
import {Status} from './Status'

export const IGNORE = '__ignore__'

export interface MappingRowProps {
  row: Row
  fields: FieldInfo[]
  /** The value as it will be used, which for a slug is made from the title. */
  text: string
  problem?: string
  hint?: string
  image?: ImageState
  imageActions: ImageActions
  onTarget: (id: string, target: string | null, ignored: boolean) => void
  onText: (id: string, text: string) => void
}

const SOURCES: Record<Row['source'], string> = {
  frontmatter: '',
  heading: 'Used as the title',
  slug: 'Made from the title',
  body: 'The text below the frontmatter',
}

function allows(row: Row, field: FieldInfo): boolean {
  if (row.source === 'body') return isBodyField(field)
  if (row.source === 'slug') return field.kind === 'slug'
  return field.kind !== 'unsupported'
}

function rowStatus(row: Row): RowStatus {
  if (row.ignored) return 'ignored'
  return row.target ? 'mapped' : 'unmatched'
}

export function MappingRow(props: MappingRowProps): ReactElement {
  const {row, fields, text, problem, hint, image, imageActions, onTarget, onText} = props
  const status = rowStatus(row)
  const field = fields.find(({name}) => name === row.target)
  const imageProblem = image && (image.status === 'needs-file' || image.status === 'blocked')
  const isGuess = row.match === 'fuzzy'
  const review = status === 'unmatched' || Boolean(problem) || Boolean(imageProblem) || isGuess
  const noteId = `mdp-note-${row.id}`

  return (
    <tr data-review={review && status !== 'ignored'} data-row={row.label} data-status={status}>
      <th scope="row">
        {row.label}
        {SOURCES[row.source] && <small>{SOURCES[row.source]}</small>}
      </th>
      <td>
        {row.source === 'body' ? (
          <div className="mdp-static">{describeBody(text)}</div>
        ) : (
          <textarea
            aria-describedby={noteId}
            aria-invalid={Boolean(problem) && status !== 'ignored'}
            aria-label={`Value of ${row.label}`}
            className="mdp-field"
            disabled={row.ignored && row.source === 'frontmatter'}
            onChange={(event) => onText(row.id, event.currentTarget.value)}
            rows={1}
            value={text}
          />
        )}
        <div id={noteId}>
          {status !== 'ignored' && problem && <div className="mdp-problem">{problem}</div>}
          {status === 'unmatched' && row.reason && <div className="mdp-problem">{row.reason}</div>}
          {status === 'mapped' && isGuess && !problem && (
            <div className="mdp-problem">
              The names are close but not the same. Check that {field?.title} is right.
            </div>
          )}
          {status !== 'ignored' && hint && <div className="mdp-hint">{hint}</div>}
        </div>
        {status !== 'ignored' && image && <ImageControl actions={imageActions} image={image} />}
      </td>
      <td>
        <select
          aria-label={`${row.label} maps to`}
          className="mdp-field"
          onChange={({currentTarget: {value}}) =>
            onTarget(row.id, value === IGNORE || value === '' ? null : value, value === IGNORE)
          }
          value={row.ignored ? IGNORE : (row.target ?? '')}
        >
          {!row.target && <option value="">Choose a field…</option>}
          {fields
            .filter((item) => row.source === 'frontmatter' || allows(row, item))
            .map((item) => (
              <option disabled={!allows(row, item)} key={item.name} value={item.name}>
                {item.title}
                {allows(row, item) ? '' : ' (not supported yet)'}
              </option>
            ))}
          <option value={IGNORE}>
            {row.source === 'heading' ? 'Keep it in the body' : 'Do not import'}
          </option>
        </select>
      </td>
      <td>
        <Status review={review} status={status} />
      </td>
    </tr>
  )
}

function describeBody(markdown: string): string {
  const words = markdown.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length
  return `${words.toLocaleString('en')} ${words === 1 ? 'word' : 'words'}`
}
