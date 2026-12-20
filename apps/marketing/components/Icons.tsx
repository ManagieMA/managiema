import type { ReactNode } from 'react'

type IconProps = { className?: string; title?: string }

function SvgIcon({ children, className, title }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title === undefined ? true : undefined}
      role={title === undefined ? undefined : 'img'}
      focusable="false"
    >
      {title === undefined ? null : <title>{title}</title>}
      {children}
    </svg>
  )
}

export function IconStock(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" />
      <path d="M3 7.5 12 12l9-4.5M12 12v9" />
    </SvgIcon>
  )
}

export function IconSales(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </SvgIcon>
  )
}

export function IconCustomers(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <circle cx="17.5" cy="9" r="2.5" />
      <path d="M16 20a4.5 4.5 0 0 1 5-4.4" />
    </SvgIcon>
  )
}

export function IconReports(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M4 20v-9M10 20V4M16 20v-6" />
      <path d="M2 20h20" />
    </SvgIcon>
  )
}

export function IconMenu(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </SvgIcon>
  )
}

export function IconClose(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </SvgIcon>
  )
}

export function IconArrow(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </SvgIcon>
  )
}

export function IconGlobe(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z" />
    </SvgIcon>
  )
}

export function IconChevron(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m6 9 6 6 6-6" />
    </SvgIcon>
  )
}

export function IconCheck(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m5 12 4 4L19 6" />
    </SvgIcon>
  )
}

export function IconMail(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </SvgIcon>
  )
}

export function IconPhone(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M7 3h3l1.5 5-2 1.5a15 15 0 0 0 5 5L16 12.5 21 14v3a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />
    </SvgIcon>
  )
}

export function IconMapPin(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </SvgIcon>
  )
}

export function toolIcon(name: 'package' | 'receipt' | 'users' | 'chart') {
  switch (name) {
    case 'package':
      return IconStock
    case 'receipt':
      return IconSales
    case 'users':
      return IconCustomers
    case 'chart':
      return IconReports
  }
}
