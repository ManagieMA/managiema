const paths: Record<string, string> = {
  home: 'M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  box: 'M20 8.5 12 4 4 8.5v7L12 20l8-4.5zM4 8.5 12 13l8-4.5M12 13v7',
  tag: 'M4 4h6.5L20 13.5 13 20.5 4 11.5zM8 8h.01',
  truck:
    'M3 6h11v10H3zM14 9h3.5L21 12.5V16h-7zM7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3',
  layers: 'M12 3 3 8l9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  swap: 'M4 8h13l-3.5-3.5M20 16H7l3.5 3.5',
  alert: 'M12 3 2.5 20h19zM12 9v4.5M12 17h.01',
  cart:
    'M3 4h2l2.5 11h10L20 7H6M9.5 19.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4M17 19.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4',
  users:
    'M8 12.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2 20.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5.5a3 3 0 0 1 0 6M21 20.5c0-2.6-1.4-4.5-3.5-5.2',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  chart: 'M3 21h18M6.5 21V11M12 21V4.5M17.5 21v-6',
  settings:
    'M12 2.5v3M12 18.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
  gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M16.5 16.5 21 21',
  bell: 'M18 15V10a6 6 0 1 0-12 0v5l-2 3h16zM10 21h4',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 3v11M8 10.5l4 4 4-4M4 19h16',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  arrowDown: 'M12 5v14M6 13l6 6 6-6',
  check: 'M4 12.5 9 17.5 20 6.5',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  dots: 'M6 12h.01M12 12h.01M18 12h.01',
  close: 'M6 6l12 12M18 6 6 18',
  building: 'M4 21V5l8-3v19M12 8h8v13M7 8h.01M7 12h.01M7 16h.01M16 12h.01M16 16h.01M2 21h20',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z',
  palette:
    'M12 21a9 9 0 1 1 0-18c4.5 0 8 3 8 6.5 0 2.4-1.8 4-4 4h-1.8a1.7 1.7 0 0 0-1.4 2.6c.4.6.2 1.4-.4 1.9-.8-.3-1.7-.5-2.4-1M7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
}

export type IconName = keyof typeof paths

export function Icon({
  name,
  size = 18,
  className,
}: {
  name: IconName | string
  size?: number
  className?: string
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] ?? ''} />
    </svg>
  )
}
