import type { ReactNode } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'

export interface ButtonProps {
  readonly label: string
  readonly onPress: () => void
  readonly variant?: 'primary' | 'secondary' | 'danger'
  readonly disabled?: boolean
  readonly accessibilityLabel?: string
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  accessibilityLabel,
}: ButtonProps): ReactNode {
  const tone =
    variant === 'primary'
      ? 'bg-blue-500 active:bg-blue-600'
      : variant === 'danger'
        ? 'bg-red-600 active:bg-red-700'
        : 'bg-mist active:bg-blue-100 dark:bg-surfaceDark-2'
  const textTone = variant === 'secondary' ? 'text-ink dark:text-white' : 'text-white'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-11 items-center justify-center rounded-control px-5 py-2.5 ${tone} ${disabled ? 'opacity-50' : ''}`}
    >
      <Text className={`text-sm font-semibold ${textTone}`}>{label}</Text>
    </Pressable>
  )
}

export function Card({
  children,
  className = '',
}: {
  readonly children: ReactNode
  readonly className?: string
}): ReactNode {
  return (
    <View
      className={`rounded-card border border-line bg-white p-5 shadow-tinted dark:border-lineDark dark:bg-surfaceDark-1 ${className}`}
    >
      {children}
    </View>
  )
}

export function SectionTitle({
  title,
  hint,
}: {
  readonly title: string
  readonly hint?: string
}): ReactNode {
  return (
    <View className="mb-4">
      <Text className="text-lg font-bold text-ink dark:text-white">{title}</Text>
      {hint === undefined ? null : (
        <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">{hint}</Text>
      )}
    </View>
  )
}

export function Badge({
  label,
  tone = 'neutral',
}: {
  readonly label: string
  readonly tone?: 'neutral' | 'positive' | 'warning' | 'danger' | 'brand'
}): ReactNode {
  const tones = {
    neutral: 'bg-mist text-text2 dark:bg-surfaceDark-2 dark:text-textOnDark2',
    positive: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200',
    warning: 'bg-amber-50 text-amberText dark:bg-amber-950 dark:text-amber-200',
    danger: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200',
    brand: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200',
  } as const
  return (
    <View className={`self-start rounded-pill px-2.5 py-1 ${tones[tone]}`}>
      <Text className="text-xs font-semibold">{label}</Text>
    </View>
  )
}

export function StatTile({
  label,
  value,
  hint,
}: {
  readonly label: string
  readonly value: string
  readonly hint?: string
}): ReactNode {
  return (
    <Card className="min-w-40 flex-1">
      <Text className="text-xs font-semibold uppercase tracking-wide text-textMuted dark:text-textOnDark2">
        {label}
      </Text>
      <Text className="mt-2 text-2xl font-bold text-ink dark:text-white">{value}</Text>
      {hint === undefined ? null : (
        <Text className="mt-1 text-xs text-text2 dark:text-textOnDark2">{hint}</Text>
      )}
    </Card>
  )
}

export function Screen({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <ScrollView
      className="flex-1 bg-mist px-4 py-5 dark:bg-ink"
      contentContainerStyle={{ gap: 16 }}
    >
      {children}
    </ScrollView>
  )
}

export function EmptyState({
  title,
  message,
}: {
  readonly title: string
  readonly message: string
}): ReactNode {
  return (
    <Card>
      <Text className="text-base font-semibold text-ink dark:text-white">{title}</Text>
      <Text className="mt-2 text-sm text-text2 dark:text-textOnDark2">{message}</Text>
    </Card>
  )
}

export function ErrorState({
  title,
  message,
  retryLabel,
  onRetry,
}: {
  readonly title: string
  readonly message: string
  readonly retryLabel: string
  readonly onRetry?: () => void
}): ReactNode {
  return (
    <Card>
      <Text className="text-base font-semibold text-red-700 dark:text-red-200">{title}</Text>
      <Text className="mt-2 text-sm text-text2 dark:text-textOnDark2">{message}</Text>
      {onRetry === undefined ? null : (
        <View className="mt-4">
          <Button label={retryLabel} onPress={onRetry} variant="secondary" />
        </View>
      )}
    </Card>
  )
}

export interface Column<T> {
  readonly key: string
  readonly title: string
  readonly render: (row: T) => string
  readonly width?: number
}

export function DataTable<T>({
  columns,
  rows,
  emptyTitle,
  emptyMessage,
  keyOf,
}: {
  readonly columns: readonly Column<T>[]
  readonly rows: readonly T[]
  readonly emptyTitle: string
  readonly emptyMessage: string
  readonly keyOf: (row: T) => string
}): ReactNode {
  if (rows.length === 0) return <EmptyState title={emptyTitle} message={emptyMessage} />
  return (
    <ScrollView horizontal>
      <View className="min-w-full overflow-hidden rounded-card border border-line bg-white dark:border-lineDark dark:bg-surfaceDark-1">
        <View className="flex-row bg-blue-50 dark:bg-surfaceDark-2">
          {columns.map((column) => (
            <View key={column.key} style={{ width: column.width ?? 150 }} className="p-3">
              <Text className="text-xs font-bold uppercase text-blue-700 dark:text-blue-200">
                {column.title}
              </Text>
            </View>
          ))}
        </View>
        {rows.map((row, index) => (
          <View
            key={keyOf(row)}
            className={`flex-row border-t border-line dark:border-lineDark ${index % 2 === 1 ? 'bg-mist dark:bg-surfaceDark-1' : ''}`}
          >
            {columns.map((column) => (
              <View key={column.key} style={{ width: column.width ?? 150 }} className="p-3">
                <Text className="text-sm text-ink dark:text-white" numberOfLines={2}>
                  {column.render(row)}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  )
}

export function ProgressBar({
  value,
  label,
}: {
  readonly value: number
  readonly label: string
}): ReactNode {
  const percent = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <View className="gap-1.5">
      <Text className="text-sm text-ink dark:text-white">{label}</Text>
      <View className="h-2 overflow-hidden rounded-pill bg-blue-100 dark:bg-surfaceDark-2">
        <View className="h-full rounded-pill bg-blue-500" style={{ width: `${percent}%` }} />
      </View>
    </View>
  )
}

export function ListRow({
  title,
  subtitle,
  trailing,
  onPress,
}: {
  readonly title: string
  readonly subtitle?: string
  readonly trailing?: string
  readonly onPress?: () => void
}): ReactNode {
  const content = (
    <View className="flex-row items-center justify-between gap-3 py-3">
      <View className="flex-1">
        <Text className="text-base font-semibold text-ink dark:text-white">{title}</Text>
        {subtitle === undefined ? null : (
          <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">{subtitle}</Text>
        )}
      </View>
      {trailing === undefined ? null : (
        <Text className="text-sm font-semibold text-blue-600 dark:text-linkOnDark">{trailing}</Text>
      )}
    </View>
  )
  if (onPress === undefined) return content
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="active:opacity-70">
      {content}
    </Pressable>
  )
}
