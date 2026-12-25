import {ImageIcon} from '@sanity/icons/Image'
import {UploadIcon} from '@sanity/icons/Upload'
import {Spinner} from '@sanity/ui'
import {type ReactElement, useRef} from 'react'

import type {ImageState} from '../../types'
import type {ImageActions} from '../hooks'
import {PorterButton} from '../ui'

interface ImageControlProps {
  image: ImageState
  actions: Pick<ImageActions, 'addFile' | 'leaveOut' | 'include'>
}

export function FileButton({
  onFiles,
  text,
  label,
  multiple,
  primary,
}: {
  onFiles: (files: File[]) => void
  text: string
  label?: string
  multiple?: boolean
  primary?: boolean
}): ReactElement {
  const input = useRef<HTMLInputElement>(null)
  return (
    <span>
      <PorterButton
        aria-label={label}
        icon={UploadIcon}
        onClick={() => input.current?.click()}
        padding={2}
        primary={primary}
        text={text}
      />
      <input
        accept="image/*"
        aria-label={label ?? text}
        aria-hidden="true"
        className="mdp-hidden"
        multiple={multiple}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (files.length > 0) onFiles(files)
        }}
        ref={input}
        tabIndex={-1}
        type="file"
      />
    </span>
  )
}

function describe(image: ImageState): string {
  switch (image.status) {
    case 'checking':
      return 'Fetching the image…'
    case 'ready':
      return image.kind === 'remote' && !image.previewUrl?.startsWith('blob:')
        ? 'Fetched from the web. It will be copied to Sanity.'
        : 'Ready to upload to Sanity.'
    case 'needs-file':
      return 'This image is on your computer. Choose the file to include it.'
    case 'blocked':
      return image.message ?? 'The image could not be fetched. Upload it here instead.'
    default:
      return 'Left out of the document.'
  }
}

/** Shows one image and lets the editor supply, replace or leave it out. */
export function ImageControl({image, actions}: ImageControlProps): ReactElement {
  const {src, status, fileName, previewUrl} = image
  const needsAction = status === 'needs-file' || status === 'blocked'
  return (
    <div className="mdp-image">
      {status === 'ready' && previewUrl ? (
        <img alt="" referrerPolicy="no-referrer" src={previewUrl} />
      ) : (
        <span className="mdp-thumb">{status === 'checking' ? <Spinner /> : <ImageIcon />}</span>
      )}
      <div>
        <div className={needsAction ? 'mdp-problem' : 'mdp-hint'} role="status">
          {describe(image)}
        </div>
        <div className="mdp-image-actions">
          {status !== 'ignored' && status !== 'checking' && (
            <FileButton
              label={`Upload ${fileName}`}
              onFiles={([file]) => actions.addFile(src, file)}
              primary={needsAction}
              text={status === 'ready' ? 'Replace' : 'Upload image'}
            />
          )}
          {status === 'ignored' ? (
            <PorterButton
              aria-label={`Include ${fileName}`}
              onClick={() => actions.include(src)}
              padding={2}
              text="Include"
            />
          ) : (
            <PorterButton
              aria-label={`Leave out ${fileName}`}
              onClick={() => actions.leaveOut(src)}
              padding={2}
              text="Leave out"
            />
          )}
        </div>
      </div>
    </div>
  )
}
