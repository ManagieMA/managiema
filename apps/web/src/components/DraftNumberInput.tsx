import { useEffect, useState, type ComponentProps } from 'react'
import { Input } from '@managie/ui-web'

interface DraftNumberInputProps extends Omit<ComponentProps<typeof Input>, 'value' | 'onChange'> {
  value: number
  format: (value: number) => string
  parse: (raw: string) => number
  onCommit: (value: number) => void
  /** Minimum accepted value (inclusive). Values below are rejected and the field reverts. */
  min?: number
  /** Maximum accepted value (inclusive). */
  max?: number
}

/**
 * Numeric field keeping the raw draft while typing and committing a parsed value on blur/Enter.
 * Avoids controlled-input fights (typing "1.", ".5", clearing the field).
 */
export function DraftNumberInput({ value, format, parse, onCommit, min, max, ...rest }: DraftNumberInputProps) {
  const [draft, setDraft] = useState(() => format(value))

  useEffect(() => {
    setDraft(format(value))
  }, [value, format])

  const commit = () => {
    const raw = draft.trim()
    if (raw === '') {
      setDraft(format(value))
      return
    }
    const parsed = parse(raw)
    if (
      Number.isNaN(parsed) ||
      (min !== undefined && parsed < min) ||
      (max !== undefined && parsed > max)
    ) {
      setDraft(format(value))
      return
    }
    if (parsed !== value) onCommit(parsed)
    setDraft(format(parsed))
  }

  return (
    <Input
      {...rest}
      inputMode="decimal"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
          event.currentTarget.blur()
        }
      }}
    />
  )
}
