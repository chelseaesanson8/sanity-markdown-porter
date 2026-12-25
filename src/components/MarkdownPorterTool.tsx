import {Card} from '@sanity/ui'
import {type ReactElement, useCallback, useMemo, useRef, useState} from 'react'
import {type Tool, useClient, useSchema} from 'sanity'

import type {ResolvedConfig} from '../config'
import {findFeaturedImageField} from '../lib/autoMapper'
import {
  buildDocument,
  buildRows,
  findSlugText,
  headingIsUsed,
  parseBodyFor,
  suggestType,
  wantedReferences,
} from '../lib/buildDocument'
import {createDocument, createId, describeError, ImportError} from '../lib/createDocument'
import {describeSchema, type SchemaLike} from '../lib/describeSchema'
import {cleanImageSource} from '../lib/images'
import {findImages, type FoundImage} from '../lib/toPortableText'
import type {DocumentTypeInfo, ImportAction, MappingRow, ParsedMarkdown} from '../types'
import {useImages, useReferences, useSlugTaken} from './hooks'
import {ConfirmScreen, type ImportState} from './screens/ConfirmScreen'
import {MappingScreen} from './screens/MappingScreen'
import {PreviewScreen} from './screens/PreviewScreen'
import {UploadScreen} from './screens/UploadScreen'
import {styles} from './styles'
import {Note, type Step, StepIndicator} from './ui'

const API_VERSION = '2025-02-19'

const NO_ROWS: MappingRow[] = []

function Porter({
  config,
  types,
}: {
  config: ResolvedConfig
  types: DocumentTypeInfo[]
}): ReactElement {
  const client = useClient({apiVersion: API_VERSION})
  const [step, setStep] = useState<Step>('upload')
  const [parsed, setParsed] = useState<ParsedMarkdown | null>(null)
  const [typeName, setTypeName] = useState(types[0].name)
  const [rows, setRows] = useState<MappingRow[]>(NO_ROWS)
  const [featuredSrc, setFeaturedSrc] = useState<string | null>(null)
  const [action, setAction] = useState<ImportAction>(config.defaultAction)
  const [importState, setImportState] = useState<ImportState>({status: 'idle'})
  const [importId, setImportId] = useState(createId)
  const uploaded = useRef<Record<string, string>>({})
  const page = useRef<HTMLDivElement>(null)

  const type = types.find(({name}) => name === typeName) ?? types[0]
  const usesHeading = headingIsUsed(rows)
  // The preview shows the file as it is. Mapping may lift the first heading out as the title.
  const previewBody = useMemo(() => parsed && parseBodyFor(parsed, false), [parsed])
  const body = useMemo(() => parsed && parseBodyFor(parsed, usesHeading), [parsed, usesHeading])

  const bodyField = type.fields.find(
    ({name}) => name === rows.find((row) => row.source === 'body' && !row.ignored)?.target,
  )
  const bodyTakesImages = Boolean(bodyField?.body?.image || bodyField?.body?.inlineImage)
  const bodyImages = useMemo(
    () =>
      previewBody && (step === 'preview' || bodyTakesImages) ? findImages(previewBody.blocks) : [],
    [previewBody, step, bodyTakesImages],
  )
  const featuredField = findFeaturedImageField(type.fields)
  const featuredIsFilled = rows.some((row) => !row.ignored && row.target === featuredField?.name)

  const sources = useMemo(() => {
    const all = new Map<string, FoundImage>(bodyImages.map((image) => [image.src, image]))
    for (const row of rows) {
      const kind = type.fields.find(({name}) => name === row.target)?.kind
      const src = cleanImageSource(row.text)
      if (kind === 'image' && !row.ignored && src && !all.has(src)) all.set(src, {src, uses: 1})
    }
    if (featuredSrc && !featuredIsFilled) all.set(featuredSrc, {src: featuredSrc, uses: 1})
    return Array.from(all.values())
  }, [bodyImages, rows, type, featuredSrc, featuredIsFilled])
  const imageActions = useImages(sources)
  const {images} = imageActions

  const wanted = useMemo(() => wantedReferences(rows, type), [rows, type])
  const references = useReferences(client, wanted)

  const slugText = findSlugText(rows, type)
  const slugField = rows.find((row) => row.source === 'slug' && !row.ignored)?.target
  const isSlugTaken = useSlugTaken(client, type.name, slugField ?? undefined, slugText, importId)

  const built = useMemo(
    () =>
      parsed && body
        ? buildDocument({
            parsed,
            body,
            type,
            rows,
            images,
            lookupReference: references.lookup,
            featured:
              featuredField && featuredSrc && !featuredIsFilled
                ? {field: featuredField.name, src: featuredSrc}
                : undefined,
          })
        : null,
    [
      parsed,
      body,
      type,
      rows,
      images,
      references.lookup,
      featuredField,
      featuredSrc,
      featuredIsFilled,
    ],
  )

  const referenceNames = useMemo(() => {
    const names: Record<string, string> = {}
    for (const {types: refTypes, names: wantedNames} of wanted) {
      for (const name of wantedNames) {
        const id = references.lookup(refTypes, name)
        if (id) names[id] = name
      }
    }
    return names
  }, [wanted, references])

  const goTo = (next: Step) => {
    setStep(next)
    setImportState({status: 'idle'})
    page.current?.scrollTo({top: 0})
  }

  const rowsFor = (file: ParsedMarkdown, target: DocumentTypeInfo): MappingRow[] =>
    buildRows(file, target, {
      aliases: config.aliases,
      bodyField: config.bodyField[target.name],
    })

  const handleRead = (file: ParsedMarkdown) => {
    const suggested = suggestType(file, types, config.aliases) ?? types[0]
    imageActions.reset()
    uploaded.current = {}
    setImportId(createId())
    setFeaturedSrc(null)
    setParsed(file)
    setTypeName(suggested.name)
    setRows(rowsFor(file, suggested))
    goTo('preview')
  }

  const handleType = (name: string) => {
    const next = types.find((item) => item.name === name)
    if (!next || !parsed) return
    setTypeName(name)
    setFeaturedSrc(null)
    // Match again, but keep anything the editor typed.
    setRows((current) =>
      rowsFor(parsed, next).map((row) => {
        const before = current.find(({id}) => id === row.id)
        return before?.edited ? {...row, text: before.text, edited: true} : row
      }),
    )
  }

  const handleTarget = (id: string, target: string | null, ignored: boolean) => {
    const title = type.fields.find(({name}) => name === target)?.title
    setRows((current) =>
      current.map((row) => {
        if (row.id === id) {
          return {...row, target, ignored, match: target ? 'manual' : null, reason: undefined}
        }
        // A field holds one value, so the row that had it needs a new home.
        return target && row.target === target && !row.ignored
          ? {...row, target: null, match: null, reason: `${title} is now filled by another row.`}
          : row
      }),
    )
  }

  const handleText = (id: string, text: string) =>
    setRows((current) =>
      current.map((row) => {
        if (row.id !== id) return row
        // Clearing the slug goes back to making it from the title.
        return {...row, text, edited: row.source !== 'slug' || text !== ''}
      }),
    )

  const handleFeatured = (file: File | null) => {
    if (!file) {
      setFeaturedSrc(null)
      return
    }
    const src = `featured/${file.name}`
    setFeaturedSrc(src)
    imageActions.addFile(src, file)
    delete uploaded.current[src]
  }

  const addFile = useCallback(
    (src: string, file: File) => {
      delete uploaded.current[src]
      imageActions.addFile(src, file)
    },
    [imageActions],
  )

  const handleConfirm = async () => {
    if (!built || importState.status === 'working') return
    setImportState({status: 'working', message: 'Starting'})
    try {
      const saved = await createDocument({
        client,
        id: importId,
        built,
        images,
        action,
        uploaded: uploaded.current,
        onProgress: (message) => setImportState({status: 'working', message}),
      })
      setImportState({status: 'done', saved})
      page.current?.scrollTo({top: 0})
    } catch (cause) {
      const error = cause instanceof ImportError ? cause : describeError(cause, 'importing')
      setImportState({status: 'failed', error})
      page.current?.scrollTo({top: 0})
    }
  }

  const isFetching = Object.values(images).some(({status}) => status === 'checking')
  let busy: string | null = null
  if (isFetching) busy = 'Fetching images…'
  else if (references.isLoading) busy = 'Looking up linked documents…'

  return (
    <div className="mdp" ref={page}>
      <div className="mdp-page" data-step={step}>
        <Card className="mdp-modal" scheme="light">
          <div className="mdp-head">
            <StepIndicator done={importState.status === 'done'} step={step} />
          </div>
          {step === 'upload' && <UploadScreen onRead={handleRead} />}
          {step === 'preview' && parsed && previewBody && (
            <PreviewScreen
              body={previewBody}
              images={images}
              onBack={() => goTo('upload')}
              onContinue={() => goTo('map')}
              parsed={parsed}
            />
          )}
          {step === 'map' && built && (
            <MappingScreen
              bodyImages={bodyImages.flatMap(({src}) => images[src] ?? [])}
              busy={busy}
              defaultAction={config.defaultAction}
              featured={
                featuredField && !featuredIsFilled
                  ? {field: featuredField, image: featuredSrc ? images[featuredSrc] : undefined}
                  : null
              }
              imageActions={{...imageActions, addFile}}
              isSlugTaken={isSlugTaken}
              lookupError={references.error}
              onBack={() => goTo('preview')}
              onContinue={(next) => {
                setAction(next)
                goTo('confirm')
              }}
              onFeatured={handleFeatured}
              onTarget={handleTarget}
              onText={handleText}
              onType={handleType}
              problems={built.problems}
              rows={rows}
              slugText={slugText}
              type={type}
              types={types}
            />
          )}
          {step === 'confirm' && built && (
            <ConfirmScreen
              action={action}
              built={built}
              images={images}
              importId={importId}
              onBack={() => goTo('map')}
              onConfirm={handleConfirm}
              onRestart={() => goTo('upload')}
              referenceNames={referenceNames}
              state={importState}
              type={type}
              types={types}
            />
          )}
        </Card>
      </div>
    </div>
  )
}

function NoTypes({config}: {config: ResolvedConfig}): ReactElement {
  return (
    <div className="mdp">
      <div className="mdp-page" data-step="upload">
        <Note title="There is no document type to import into." tone="review">
          <p>
            {config.documentTypes
              ? `None of the types in the documentTypes option exist in this Studio: ${config.documentTypes.join(', ')}.`
              : 'Add a document type to your schema, then come back.'}
          </p>
        </Note>
      </div>
    </div>
  )
}

/** The tool itself: reads the schema, then holds the file and the editor's choices across steps. */
export function MarkdownPorterTool({tool}: {tool: Tool<ResolvedConfig>}): ReactElement {
  const config = tool.options as ResolvedConfig
  const schema = useSchema() as unknown as SchemaLike
  const types = useMemo(() => describeSchema(schema, config.documentTypes), [schema, config])
  return (
    <>
      <style>{styles}</style>
      {types.length > 0 ? <Porter config={config} types={types} /> : <NoTypes config={config} />}
    </>
  )
}
