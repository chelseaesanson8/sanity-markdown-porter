import type {ReactElement, SVGProps} from 'react'

/** The Markdown Porter mark: assets/icon-small.svg, in the colour of the text around it. */
export function PorterIcon(props: SVGProps<SVGSVGElement>): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="currentColor"
      height="1em"
      viewBox="0 0 16 16"
      width="1em"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path d="M4 1H9.5C11.985 1 14 3.015 14 5.5C14 7.985 11.985 10 9.5 10H9V15H6V4.5C6 3.672 5.328 3 4.5 3C3.672 3 3 3.672 3 4.5V15H1V4C1 2.343 2.343 1 4 1Z" />
    </svg>
  )
}
