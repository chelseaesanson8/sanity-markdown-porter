import {ArrowRightIcon} from '@sanity/icons/ArrowRight'
import type {ReactElement} from 'react'

import type {ParsedBody} from '../../lib/toPortableText'
import type {ImageState, ParsedMarkdown} from '../../types'
import {PortableBody} from '../PortableBody'
import {Note, PorterButton, ScreenTitle} from '../ui'

interface PreviewScreenProps {
  parsed: ParsedMarkdown
  body: ParsedBody
  images: Record<string, ImageState>
  onBack: () => void
  onContinue: () => void
}

export function PreviewScreen(props: PreviewScreenProps): ReactElement {
  const {parsed, body, images, onBack, onContinue} = props
  const {frontmatter, fileName, notices} = parsed
  return (
    <>
      <div className="mdp-content">
        <div className="mdp-stack">
          <ScreenTitle
            lede={`This is what we read from ${fileName}. Nothing has been imported yet.`}
          >
            Check the file
          </ScreenTitle>
          {notices.map((notice) => (
            <Note key={notice} title="From Notion" tone="review">
              <p>{notice}</p>
            </Note>
          ))}
          <div className="mdp-split">
            <section aria-labelledby="mdp-frontmatter" className="mdp-panel">
              <h2 id="mdp-frontmatter">Frontmatter</h2>
              {frontmatter.length > 0 ? (
                <dl className="mdp-facts">
                  {frontmatter.map(({key, text}) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{text || <span className="mdp-small">Empty</span>}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mdp-hint">
                  None in this file.
                  {parsed.heading && ' The first heading can be used as the title.'}
                </p>
              )}
            </section>
            {/* Scrolls on its own, so it has to be reachable by keyboard. */}
            <section aria-label="Body" className="mdp-panel mdp-scroll" tabIndex={0}>
              {body.blocks.length > 0 ? (
                <PortableBody blocks={body.blocks} images={images} />
              ) : (
                <p className="mdp-small">This file has no body text.</p>
              )}
            </section>
          </div>
        </div>
      </div>
      <div className="mdp-foot">
        <PorterButton onClick={onBack} text="Back" />
        <PorterButton
          iconRight={ArrowRightIcon}
          onClick={onContinue}
          primary
          text="Continue to mapping"
        />
      </div>
    </>
  )
}
