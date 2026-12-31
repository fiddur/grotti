import type { ComponentChildren } from 'preact'

const drawings = {
  lists: (
    <>
      <path d="M10 6h10M10 12h10M10 18h10" />
      <circle cx="5" cy="6" r="1.3" />
      <circle cx="5" cy="12" r="1.3" />
      <circle cx="5" cy="18" r="1.3" />
    </>
  ),
  pantry: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M4 12h16M10 7.5h4M10 16.5h4" />
    </>
  ),
  recipes: (
    <>
      <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
      <path d="M5 17a3 3 0 0 1 3-3h11M9 8h6" />
    </>
  ),
  household: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.8 3-6 6.5-6s5.9 2.2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2 .8 3.2 2.7 3.5 5.5" />
    </>
  ),
  server: (
    <>
      <rect x="4" y="4" width="16" height="7" rx="1.5" />
      <rect x="4" y="13" width="16" height="7" rx="1.5" />
      <path d="M8 7.5h.01M8 16.5h.01" />
    </>
  ),
  account: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
    </>
  ),
  download: <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  assistant: <path d="M4 17l5-5-5-5M12 18h8" />,
  app: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
      <path d="M13 7.5h3a1.5 1.5 0 0 1 1.5 1.5V13M11 16.5H8A1.5 1.5 0 0 1 6.5 15V11" />
    </>
  ),
  home: <path d="M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z" />,
  down: <path d="M6 9l6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  undo: <path d="M8.5 5L4 9.5 8.5 14M4 9.5h10a5.5 5.5 0 0 1 0 11H9" />,
  label: (
    <>
      <path d="M4 4h8l8.5 8.5-7.5 7.5L4 11.5z" />
      <path d="M8.3 8.3h.01" stroke-width="3" />
    </>
  ),
  cross: <path d="M6 6l12 12M18 6L6 18" />,
  link: (
    <path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />
  ),
  key: (
    <>
      <circle cx="8" cy="15.5" r="4" />
      <path d="M11 12.5L20 3.5M16.5 7l3 3" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="1.5" />
      <path d="M5 15H4V4h11v1" />
    </>
  ),
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />,
  leave: <path d="M14 4H5v16h9M10 12h10M16.5 8.5L20 12l-3.5 3.5" />,
  move: <path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4" />,
  sync: <path d="M5 10a7.5 7.5 0 0 1 13-2.5L20 10M20 5v5h-5M19 14a7.5 7.5 0 0 1-13 2.5L4 14M4 19v-5h5" />,
  merge: <path d="M5 4c0 6 7 5 7 11v5M19 4c0 6-7 5-7 11M8.5 16.5L12 20l3.5-3.5" />,
  tick: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  share: (
    <>
      <circle cx="6" cy="12" r="2.6" />
      <circle cx="17.5" cy="5.5" r="2.6" />
      <circle cx="17.5" cy="18.5" r="2.6" />
      <path d="M8.3 10.7l6.9-3.9M8.3 13.3l6.9 3.9" />
    </>
  ),
  more: <path d="M12 5.5h.01M12 12h.01M12 18.5h.01" stroke-width="3.5" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />,
  comment: <path d="M4 5h16v11h-9l-4 4v-4H4z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5.3l3.3 2" />
    </>
  ),
  no_signal: (
    <path d="M4 4l16 16M2.5 9.5A14 14 0 0 1 7 6.6M10.5 5.6A14 14 0 0 1 21.5 9.5M5.8 13a9.3 9.3 0 0 1 4.2-2.3M14.5 11A9.3 9.3 0 0 1 18.2 13M9 16.3a4.5 4.5 0 0 1 5-.6M12 19.5h.01" />
  ),
  later: (
    <>
      <path d="M3.5 14.5a8.3 8.3 0 0 1 15.7-1.8M20.7 7l-1.4 5.9-5.8-1.7" />
      <circle cx="11.5" cy="18" r="1.3" fill="currentColor" />
    </>
  ),
  cart: (
    <>
      <path d="M2.5 4H5l2.6 11.5h10.2L20.5 7.5H6" />
      <circle cx="9" cy="19.5" r="1.4" />
      <circle cx="16.5" cy="19.5" r="1.4" />
    </>
  ),
  back: <path d="M20 12H4.5M11 5.5L4.5 12l6.5 6.5" />,
  next: <path d="M9.5 6l6 6-6 6" />,
} satisfies Record<string, ComponentChildren>

export type IconName = keyof typeof drawings

export const Icon = ({ name }: { name: IconName }) => (
  <svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {drawings[name]}
  </svg>
)
