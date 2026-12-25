import type {ReactElement} from 'react'

import type {ImageState} from '../../types'
import type {ImageActions} from '../hooks'
import {ImageControl} from './ImageControl'
import {imageRowStatus, Status} from './Status'

interface ImageRowProps {
  image: ImageState
  actions: ImageActions
  bodyTitle: string
}

/** One row per image in the body. */
export function ImageRow({image, actions, bodyTitle}: ImageRowProps): ReactElement {
  const {status, review} = imageRowStatus(image)
  return (
    <tr data-review={review} data-status={status}>
      <th scope="row">
        {image.fileName}
        <small>{image.uses > 1 ? `Image, used ${image.uses} times` : 'Image in the body'}</small>
      </th>
      <td>
        <ImageControl actions={actions} image={image} />
      </td>
      <td>
        <div className="mdp-static">{status === 'ignored' ? 'Nothing' : `Inside ${bodyTitle}`}</div>
      </td>
      <td>
        <Status label={review ? 'Needs a file' : undefined} review={review} status={status} />
      </td>
    </tr>
  )
}
