import logoLight from './brand/managie-horizontal-color-light.svg?raw'
import logoDark from './brand/managie-horizontal-color-dark.svg?raw'
import markLight from './brand/managie-mark-light.svg?raw'
import iconTile from './brand/managie-icon-color.svg?raw'

/** Horizontal lockup from the brand kit. Files are inlined unmodified. */
export function BrandLockup({ variant = 'light', className }: { variant?: 'light' | 'dark'; className?: string }) {
  return (
    <span
      className={`brand-lockup${className ? ` ${className}` : ''}`}
      dangerouslySetInnerHTML={{ __html: variant === 'dark' ? logoDark : logoLight }}
    />
  )
}

/** Bare "m" mark. With `animated`, the two strokes draw once on load. */
export function BrandMark({ animated = false }: { animated?: boolean }) {
  return (
    <span
      className={`brand-mark${animated ? ' brand-mark-draw' : ''}`}
      dangerouslySetInnerHTML={{ __html: markLight }}
    />
  )
}

/** Rounded-square tile icon. */
export function BrandTile() {
  return <span className="brand-tile" dangerouslySetInnerHTML={{ __html: iconTile }} />
}
