import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {CheckmarkCircleIcon} from '@sanity/icons/CheckmarkCircle'
import {WarningOutlineIcon} from '@sanity/icons/WarningOutline'
import {Button} from '@sanity/ui'
import {type ComponentType, type ReactElement, type ReactNode, useEffect, useRef} from 'react'

import type {ImportNotice} from '../types'

interface PorterButtonProps {
  'aria-label'?: string
  disabled?: boolean
  icon?: ComponentType
  iconRight?: ComponentType
  onClick: () => void
  padding?: number
  primary?: boolean
  text: string
}

export function PorterButton({primary, ...props}: PorterButtonProps): ReactElement {
  return (
    <Button
      className="mdp-button"
      data-primary={primary ? 'true' : undefined}
      mode={primary ? 'default' : 'ghost'}
      type="button"
      {...props}
    />
  )
}

export type Step = 'upload' | 'preview' | 'map' | 'confirm'

const STEPS: [Step, string][] = [
  ['upload', 'Upload'],
  ['preview', 'Preview'],
  ['map', 'Map'],
  ['confirm', 'Confirm'],
]

function stepState(index: number, current: number): 'done' | 'current' | 'next' {
  if (index === current) return 'current'
  return index < current ? 'done' : 'next'
}

export function StepIndicator({step, done}: {step: Step; done?: boolean}): ReactElement {
  const current = done ? STEPS.length : STEPS.findIndex(([name]) => name === step)
  return (
    <ol aria-label="Import steps" className="mdp-steps">
      {STEPS.map(([name, title], index) => {
        const state = stepState(index, current)
        return (
          <li aria-current={state === 'current' ? 'step' : undefined} data-state={state} key={name}>
            {state === 'done' && <CheckmarkIcon aria-hidden="true" fontSize={19} />}
            {title}
            {state === 'done' && <span className="mdp-hidden">, done</span>}
          </li>
        )
      })}
    </ol>
  )
}

/** Moves focus to the new title on every step, so keyboard and screen reader users follow along. */
export function ScreenTitle({
  children,
  lede,
}: {
  children: ReactNode
  lede?: ReactNode
}): ReactElement {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus({preventScroll: true}), [])
  return (
    <div>
      <h1 ref={ref} tabIndex={-1}>
        {children}
      </h1>
      {lede && <p className="mdp-lede">{lede}</p>}
    </div>
  )
}

export type NoteTone = 'error' | 'review' | 'good' | 'plain'

export function Note({
  tone,
  title,
  children,
  icon: Icon = tone === 'good' ? CheckmarkCircleIcon : WarningOutlineIcon,
}: {
  tone: NoteTone
  title?: ReactNode
  children?: ReactNode
  icon?: ComponentType
}): ReactElement {
  return (
    <div className="mdp-note" data-tone={tone} role={tone === 'error' ? 'alert' : undefined}>
      <Icon />
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  )
}

export function NoticeList({notices}: {notices: ImportNotice[]}): ReactElement | null {
  const leftOut = notices.filter(({level}) => level === 'left-out')
  const changed = notices.filter(({level}) => level === 'changed')
  if (notices.length === 0) {
    return (
      <Note title="Everything in the file will be imported." tone="good">
        <p>Nothing is left out or changed.</p>
      </Note>
    )
  }
  return (
    <>
      {leftOut.length > 0 && (
        <Note title="Will not be imported" tone="review">
          <ul>
            {leftOut.map(({message}, index) => (
              // Two rows can have the same message.
              // eslint-disable-next-line react/no-array-index-key
              <li key={index}>{message}</li>
            ))}
          </ul>
        </Note>
      )}
      {changed.length > 0 && (
        <Note title="Changed on the way in" tone="plain">
          <ul>
            {changed.map(({message}) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Note>
      )}
    </>
  )
}
