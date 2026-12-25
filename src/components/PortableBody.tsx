import {ImageIcon} from '@sanity/icons/Image'
import {createElement, type ReactElement, type ReactNode} from 'react'

import {PENDING_ASSET} from '../lib/buildDocument'
import {isSpan, isTextBlock, type Span, tableRows, type TextBlock} from '../lib/toPortableText'
import type {BodyShape, ImageState, PortableBlock} from '../types'

interface BodyProps {
  blocks: PortableBlock[]
  images: Record<string, ImageState>
  /** Names the field's own types. Leave out for content that is not fitted to a field yet. */
  shape?: BodyShape
}

const DECORATORS: Record<string, string> = {
  strong: 'strong',
  bold: 'strong',
  em: 'em',
  italic: 'em',
  emphasis: 'em',
  code: 'code',
  inlineCode: 'code',
  'strike-through': 's',
  strike: 's',
  strikethrough: 's',
  strikeThrough: 's',
}

function BodySpan({span, block}: {span: Span; block: TextBlock}): ReactNode {
  return span.marks.reduceRight<ReactNode>((children, mark) => {
    const def = block.markDefs.find(({_key}) => _key === mark)
    if (def) {
      const href = String(def.href ?? def.url ?? '')
      return /^(https?:|mailto:)/i.test(href) ? (
        <a href={href} rel="noreferrer" target="_blank">
          {children}
        </a>
      ) : (
        <u>{children}</u>
      )
    }
    return DECORATORS[mark] ? createElement(DECORATORS[mark], null, children) : children
  }, span.text)
}

function BodyImage({
  block,
  images,
}: {
  block: PortableBlock
  images: BodyProps['images']
}): ReactElement {
  const ref = (block.asset as {_ref?: string} | undefined)?._ref
  const src = ref ? ref.replace(PENDING_ASSET, '') : String(block.src ?? '')
  const image = images[src]
  const alt = String(block.alt ?? image?.alt ?? '')
  if (!image?.previewUrl) {
    return (
      <span className="mdp-missing">
        <ImageIcon />
        {image?.fileName ?? src}: a file on your computer. You can add it in the next step.
      </span>
    )
  }
  return <img alt={alt} referrerPolicy="no-referrer" src={image.previewUrl} />
}

function BodyChildren({block, images}: {block: TextBlock; images: BodyProps['images']}): ReactNode {
  return block.children.map((child) =>
    isSpan(child) ? (
      <BodySpan block={block} key={child._key} span={child} />
    ) : (
      <BodyImage block={child} images={images} key={child._key} />
    ),
  )
}

function BodyTable({block, images}: BodyProps & {block: PortableBlock}): ReactElement {
  const first = (block.rows as {cells?: unknown[]}[] | undefined)?.[0]?.cells?.[0]
  const rows: ReactNode[][] =
    typeof first === 'string'
      ? (block.rows as {cells: string[]}[]).map((row) => row.cells)
      : tableRows(block).map((row) =>
          row.map((cell) =>
            cell.map((part) =>
              isTextBlock(part) ? (
                <BodyChildren block={part} images={images} key={part._key} />
              ) : (
                <BodyImage block={part} images={images} key={part._key} />
              ),
            ),
          ),
        )
  return (
    <table>
      <tbody>
        {rows.map((row, rowIndex) => (
          // Rows never move, so their position is a stable key.
          // eslint-disable-next-line react/no-array-index-key
          <tr key={rowIndex}>
            {row.map((cell, index) =>
              // eslint-disable-next-line react/no-array-index-key
              createElement(rowIndex === 0 ? 'th' : 'td', {key: index}, cell),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function BodyObject(props: BodyProps & {block: PortableBlock}): ReactElement {
  const {block, images, shape} = props
  if (block.asset || block._type === 'image') {
    const caption = block.caption ?? block.title
    return (
      <figure>
        <BodyImage block={block} images={images} />
        {caption ? <figcaption>{String(caption)}</figcaption> : null}
      </figure>
    )
  }
  if (Array.isArray(block.rows)) return <BodyTable {...props} />
  const code = block[shape?.code?.codeField ?? 'code']
  if (typeof code === 'string') {
    return (
      <pre>
        <code>{code}</code>
      </pre>
    )
  }
  if (typeof block.html === 'string') {
    return (
      <pre>
        <code>{block.html}</code>
      </pre>
    )
  }
  return <hr />
}

interface ListNode {
  block: TextBlock
  nested: ListNode[]
}

/** Turns consecutive flat list blocks back into a tree, using their levels. */
function nestList(items: TextBlock[]): ListNode[] {
  const root: ListNode[] = []
  const path: {level: number; nodes: ListNode[]}[] = [{level: 0, nodes: root}]
  for (const block of items) {
    const level = block.level ?? 1
    while (path.length > 1 && path[path.length - 1].level >= level) path.pop()
    const node: ListNode = {block, nested: []}
    path[path.length - 1].nodes.push(node)
    path.push({level, nodes: node.nested})
  }
  return root
}

function BodyList({nodes, images}: {nodes: ListNode[]; images: BodyProps['images']}): ReactNode {
  const groups: ListNode[][] = []
  for (const node of nodes) {
    const group = groups[groups.length - 1]
    if (group && group[0].block.listItem === node.block.listItem) group.push(node)
    else groups.push([node])
  }
  return groups.map((group) =>
    createElement(
      group[0].block.listItem === 'number' ? 'ol' : 'ul',
      {key: group[0].block._key},
      group.map(({block, nested}) => (
        <li key={block._key}>
          {block.checked !== undefined && (block.checked ? '☑ ' : '☐ ')}
          <BodyChildren block={block} images={images} />
          {nested.length > 0 && <BodyList images={images} nodes={nested} />}
        </li>
      )),
    ),
  )
}

/** Shows Portable Text the way a reader would see it. Never injects HTML from the file. */
export function PortableBody(props: BodyProps): ReactElement {
  const {blocks, images} = props
  const output: ReactNode[] = []
  let list: TextBlock[] = []

  const flushList = () => {
    if (list.length === 0) return
    output.push(<BodyList images={images} key={`list-${list[0]._key}`} nodes={nestList(list)} />)
    list = []
  }

  for (const block of blocks) {
    if (isTextBlock(block) && block.listItem) {
      list.push(block)
      continue
    }
    flushList()
    if (isTextBlock(block)) {
      const tag = /^(h[1-6]|blockquote)$/.test(block.style) ? block.style : 'p'
      output.push(
        createElement(tag, {key: block._key}, <BodyChildren block={block} images={images} />),
      )
    } else {
      output.push(<BodyObject {...props} block={block} key={block._key} />)
    }
  }
  flushList()
  return <div className="mdp-body">{output}</div>
}
