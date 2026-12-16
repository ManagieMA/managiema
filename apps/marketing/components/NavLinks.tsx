'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export type NavItem = { label: string; to: string }

type Props = {
  items: NavItem[]
  label: string
  className?: string
  linkClassName: string
  onNavigate?: () => void
}

export function NavLinks({ items, label, className, linkClassName, onNavigate }: Props) {
  const pathname = usePathname()
  return (
    <nav className={className} aria-label={label}>
      {items.map((item) => (
        <Link
          key={item.to}
          href={item.to}
          className={linkClassName}
          aria-current={item.to === pathname ? 'page' : undefined}
          onClick={onNavigate}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )
}
