import {Spinner} from '@sanity/ui'
import {type DragEvent, type ReactElement, useRef, useState} from 'react'

import {MarkdownFileError, readMarkdownFile} from '../../lib/parseMarkdown'
import type {ParsedMarkdown} from '../../types'
import {FileToFieldsIcon} from '../FileToFieldsIcon'
import {Note, PorterButton, ScreenTitle} from '../ui'

interface UploadScreenProps {
  onRead: (parsed: ParsedMarkdown) => void
}

export function UploadScreen({onRead}: UploadScreenProps): ReactElement {
  const input = useRef<HTMLInputElement>(null)
  const [isOver, setIsOver] = useState(false)
  const [isReading, setIsReading] = useState(false)
  const [error, setError] = useState<{message: string; detail?: string; fileName?: string}>()

  const readFiles = async (files: File[]) => {
    if (files.length === 0) return
    if (files.length > 1) {
      setError({message: 'One file at a time.', detail: 'Choose a single .md file to import.'})
      return
    }
    const [file] = files
    setError(undefined)
    setIsReading(true)
    try {
      onRead(await readMarkdownFile(file))
    } catch (cause) {
      const known = cause instanceof MarkdownFileError
      setError({
        fileName: file.name,
        message: known ? cause.message : 'This file could not be read.',
        detail: known ? cause.detail : String(cause),
      })
    }
    setIsReading(false)
  }

  // The whole card takes the drop. Missing a small target would make the browser open the file.
  const dragHandlers = {
    onDragOver: (event: DragEvent) => {
      event.preventDefault()
      setIsOver(true)
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOver(false)
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault()
      setIsOver(false)
      readFiles(Array.from(event.dataTransfer.files))
    },
  }

  return (
    <div className="mdp-content" {...dragHandlers}>
      <div className="mdp-stack">
        <ScreenTitle lede="Bring in a post you wrote in Notion, Obsidian or any other markdown editor. You review every field before anything is created.">
          Import a markdown file
        </ScreenTitle>

        <div className="mdp-drop" data-over={isOver} data-testid="mdp-drop">
          {isReading ? <Spinner /> : <FileToFieldsIcon />}
          <h2>{isOver ? 'Let go to read the file' : 'Drop a .md file here'}</h2>
          <PorterButton
            disabled={isReading}
            onClick={() => input.current?.click()}
            primary
            text="Choose a file"
          />
          <input
            accept=".md"
            aria-label="Markdown file"
            aria-hidden="true"
            className="mdp-hidden"
            onChange={(event) => {
              readFiles(Array.from(event.currentTarget.files ?? []))
              // So picking the same file again, after fixing it, still counts as a change.
              event.currentTarget.value = ''
            }}
            ref={input}
            tabIndex={-1}
            type="file"
          />
          <p className="mdp-small">One file, with or without YAML frontmatter.</p>
        </div>

        {error && (
          <Note title={error.message} tone="error">
            {error.detail && <pre>{error.detail}</pre>}
            {error.fileName && <p>Fix {error.fileName}, then drop it here again.</p>}
          </Note>
        )}
      </div>
    </div>
  )
}
