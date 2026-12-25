import type {ReactElement, SVGProps} from 'react'

/** A page of text turning into a set of fields. */
export function FileToFieldsIcon(props: SVGProps<SVGSVGElement>): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="1em"
      stroke="currentColor"
      strokeLinejoin="round"
      strokeWidth={1.2}
      viewBox="0 0 25 25"
      width="1em"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path d="M11.5 19.5h-7v-14h5l3 3v2" />
      <path d="M9.5 5.5v3h3M6.5 11.5h3M6.5 14.5h2" />
      <path d="M10.5 14.5h4m-1.5-2 2 2-2 2" />
      <path d="M17.5 10.5h4v2h-4zM17.5 13.5h4v2h-4zM17.5 16.5h4v2h-4z" />
    </svg>
  )
}
