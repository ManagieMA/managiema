type IconProps = { className?: string; title?: string }

function MaterialSymbol({ name, className, title }: IconProps & { name: string }) {
  return (
    <span
      className={`material-symbols-rounded${className ? ` ${className}` : ''}`}
      aria-hidden={title === undefined ? true : undefined}
      role={title === undefined ? 'presentation' : 'img'}
    >
      {title === undefined ? null : <span className="sr-only">{title}</span>}
      {name}
    </span>
  )
}

export function IconStock(props: IconProps) {
  return <MaterialSymbol name="inventory_2" {...props} />
}

export function IconSales(props: IconProps) {
  return <MaterialSymbol name="receipt_long" {...props} />
}

export function IconCustomers(props: IconProps) {
  return <MaterialSymbol name="group" {...props} />
}

export function IconReports(props: IconProps) {
  return <MaterialSymbol name="bar_chart" {...props} />
}

export function IconMenu(props: IconProps) {
  return <MaterialSymbol name="menu" {...props} />
}

export function IconClose(props: IconProps) {
  return <MaterialSymbol name="close" {...props} />
}

export function IconArrow(props: IconProps) {
  return <MaterialSymbol name="arrow_forward" {...props} />
}

export function IconGlobe(props: IconProps) {
  return <MaterialSymbol name="public" {...props} />
}

export function IconChevron(props: IconProps) {
  return <MaterialSymbol name="expand_more" {...props} />
}

export function IconCheck(props: IconProps) {
  return <MaterialSymbol name="check" {...props} />
}

export function IconMail(props: IconProps) {
  return <MaterialSymbol name="mail" {...props} />
}

export function IconPhone(props: IconProps) {
  return <MaterialSymbol name="call" {...props} />
}

export function IconMapPin(props: IconProps) {
  return <MaterialSymbol name="location_on" {...props} />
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
