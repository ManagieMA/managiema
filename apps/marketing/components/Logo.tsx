import Image from 'next/image'

type Props = {
  variant?: 'light' | 'dark'
  className?: string
  priority?: boolean
}

export function Logo({ variant = 'light', className, priority = false }: Props) {
  const src =
    variant === 'dark'
      ? '/brand/managie-horizontal-color-dark.svg'
      : '/brand/managie-horizontal-color-light.svg'
  return (
    <Image
      src={src}
      alt="managie.ma"
      width={150}
      height={34}
      className={className}
      priority={priority}
    />
  )
}
