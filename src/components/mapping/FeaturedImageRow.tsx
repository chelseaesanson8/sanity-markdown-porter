import type {ReactElement} from 'react'

import type {FieldInfo, ImageState} from '../../types'
import type {ImageActions} from '../hooks'
import {FileButton, ImageControl} from './ImageControl'
import {Status} from './Status'

interface FeaturedImageRowProps {
  field: FieldInfo
  image?: ImageState
  actions: ImageActions
  onAdd: (file: File) => void
  onRemove: () => void
}

/** Offered when the type has a featured image field that the file does not fill. */
export function FeaturedImageRow(props: FeaturedImageRowProps): ReactElement {
  const {field, image, actions, onAdd, onRemove} = props
  return (
    <tr data-status={image ? 'mapped' : 'ignored'}>
      <th scope="row">
        {field.title}
        <small>Not in the file</small>
      </th>
      <td>
        {image ? (
          <ImageControl actions={{...actions, leaveOut: onRemove}} image={image} />
        ) : (
          <>
            <FileButton
              label={`Add ${field.title}`}
              onFiles={([file]) => onAdd(file)}
              text="Add an image"
            />
            <div className="mdp-hint">Optional. You can also add it later in the editor.</div>
          </>
        )}
      </td>
      <td>
        <div className="mdp-static">{field.title}</div>
      </td>
      <td>{image ? <Status status="mapped" /> : <span className="mdp-hint">Optional</span>}</td>
    </tr>
  )
}
