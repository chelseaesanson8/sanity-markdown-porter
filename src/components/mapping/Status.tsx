import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {CloseIcon} from '@sanity/icons/Close'
import {WarningOutlineIcon} from '@sanity/icons/WarningOutline'
import type {ReactElement} from 'react'

import type {ImageState, RowStatus} from '../../types'

const LABELS: Record<RowStatus, string> = {
  mapped: 'Mapped',
  unmatched: 'Unmatched',
  ignored: 'Ignored',
}

interface StatusProps {
  status: RowStatus
  review?: boolean
  /** Replaces the usual word, such as when a file is needed. */
  label?: string
}

export function Status({status, review, label}: StatusProps): ReactElement {
  const needsReview = status === 'unmatched' || review
  if (status === 'ignored') {
    return (
      <span className="mdp-status" data-tone="ignored">
        <CloseIcon />
        {LABELS.ignored}
      </span>
    )
  }
  return (
    <span className="mdp-status" data-tone={needsReview ? 'review' : 'mapped'}>
      {needsReview ? <WarningOutlineIcon /> : <CheckmarkIcon />}
      {label ?? (needsReview && status === 'mapped' ? 'Check this' : LABELS[status])}
    </span>
  )
}

export function imageRowStatus(image: ImageState): {status: RowStatus; review: boolean} {
  if (image.status === 'ignored') return {status: 'ignored', review: false}
  if (image.status === 'ready' || image.status === 'checking')
    return {status: 'mapped', review: false}
  return {status: 'unmatched', review: true}
}
