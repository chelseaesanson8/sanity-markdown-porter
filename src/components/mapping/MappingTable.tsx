import type {ReactElement, ReactNode} from 'react'

/** The table around the rows. Rows come from MappingRow, ImageRow and FeaturedImageRow. */
export function MappingTable({
  fields,
  images,
}: {
  fields: ReactNode
  images: ReactNode
}): ReactElement {
  return (
    <table className="mdp-table">
      <thead>
        <tr>
          <th scope="col">From your file</th>
          <th scope="col">Value</th>
          <th scope="col">Maps to</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>{fields}</tbody>
      <tbody>{images}</tbody>
    </table>
  )
}
