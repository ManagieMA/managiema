import type { ReactElement, ReactNode } from 'react'
import { cloneElement, isValidElement, useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'

function tintIcon(icon: ReactNode, color: string): ReactNode {
  if (!isValidElement(icon)) return icon
  return cloneElement(icon as ReactElement<{ color?: string }>, { color })
}

function renderCell(value: ReactNode, className: string, numberOfLines?: number): ReactNode {
  if (typeof value === 'string' || typeof value === 'number') {
    return (
      <Text numberOfLines={numberOfLines} className={className}>
        {value}
      </Text>
    )
  }
  return value
}

export interface ButtonProps {
  readonly label: string
  readonly onPress: () => void
  readonly variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  readonly disabled?: boolean
  readonly loading?: boolean
  readonly icon?: ReactNode
  readonly fullWidth?: boolean
  readonly accessibilityLabel?: string
  readonly testID?: string
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  icon,
  fullWidth = false,
  accessibilityLabel,
  testID,
}: ButtonProps): ReactNode {
  const tone =
    variant === 'primary'
      ? 'bg-blue-500 active:bg-blue-600'
      : variant === 'danger'
        ? 'bg-red-600 active:bg-red-700'
        : variant === 'ghost'
          ? 'bg-transparent active:bg-blue-50 dark:active:bg-surfaceDark-2'
          : 'border border-line bg-white active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-1 dark:active:bg-surfaceDark-2'
  const textTone =
    variant === 'secondary' || variant === 'ghost' ? 'text-ink dark:text-textOnDark' : 'text-white'
  const inactive = disabled || loading
  const dark = useColorScheme() === 'dark'
  const iconTone =
    variant === 'primary' || variant === 'danger' ? '#FFFFFF' : dark ? '#E8ECF8' : '#0E1330'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      className={`min-h-12 flex-row items-center justify-center gap-2 rounded-control px-4 py-2.5 ${tone} ${fullWidth ? 'w-full' : ''} ${inactive ? 'opacity-50' : ''}`}
    >
      {loading ? <ActivityIndicator size="small" color={iconTone} /> : tintIcon(icon, iconTone)}
      <Text className={`text-sm font-semibold ${textTone}`}>{label}</Text>
    </Pressable>
  )
}

export function IconButton({
  label,
  icon,
  onPress,
  badge,
  active = false,
  testID,
}: {
  readonly label: string
  readonly icon: ReactNode
  readonly onPress: () => void
  readonly badge?: number | string
  readonly active?: boolean
  readonly testID?: string
}): ReactNode {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge === undefined ? label : `${label} (${badge})`}
      onPress={onPress}
      testID={testID}
      className={`relative h-11 w-11 items-center justify-center rounded-pill ${active ? 'bg-blue-100 dark:bg-surfaceDark-3' : 'bg-mist active:bg-blue-50 dark:bg-surfaceDark-2 dark:active:bg-surfaceDark-3'}`}
    >
      {icon}
      {badge === undefined || badge === 0 ? null : (
        <View className="absolute -right-1 -top-1 min-w-5 items-center justify-center rounded-pill bg-red-600 px-1">
          <Text className="text-[10px] font-bold text-white">{String(badge)}</Text>
        </View>
      )}
    </Pressable>
  )
}

export function Card({
  children,
  className = '',
  onPress,
}: {
  readonly children: ReactNode
  readonly className?: string
  readonly onPress?: () => void
}): ReactNode {
  const classes = `rounded-card border border-line bg-white p-5 shadow-tinted dark:border-lineDark dark:bg-surfaceDark-1 dark:shadow-none ${className}`
  if (onPress === undefined) return <View className={classes}>{children}</View>
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={`${classes} active:opacity-80`}
    >
      {children}
    </Pressable>
  )
}

export function PageHeader({
  title,
  overline,
  subtitle,
  action,
  onBack,
}: {
  readonly title: string
  readonly overline?: string
  readonly subtitle?: string
  readonly action?: ReactNode
  readonly onBack?: () => void
}): ReactNode {
  return (
    <View className="mb-1 flex-row flex-wrap items-start justify-between gap-3">
      <View className="min-w-0 flex-1 flex-row items-start gap-3">
        {onBack === undefined ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retour"
            onPress={onBack}
            className="mt-0.5 h-10 w-10 items-center justify-center rounded-pill border border-line bg-white active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-1 dark:active:bg-surfaceDark-2"
          >
            <Text className="text-xl font-semibold text-ink dark:text-textOnDark">←</Text>
          </Pressable>
        )}
        <View className="min-w-0 flex-1">
          {overline === undefined ? null : (
            <Text className="mb-1 text-xs font-bold uppercase tracking-[1.5px] text-blue-600 dark:text-linkOnDark">
              {overline}
            </Text>
          )}
          <Text className="text-2xl font-bold text-ink dark:text-textOnDark md:text-3xl">
            {title}
          </Text>
          {subtitle === undefined ? null : (
            <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">{subtitle}</Text>
          )}
        </View>
      </View>
      {action}
    </View>
  )
}

export function KpiCard({
  label,
  value,
  hint,
  delta,
  icon,
  tone = 'brand',
}: {
  readonly label: string
  readonly value: string
  readonly hint?: string
  readonly delta?: string
  readonly icon?: ReactNode
  readonly tone?: 'brand' | 'positive' | 'warning' | 'neutral'
}): ReactNode {
  const dark = useColorScheme() === 'dark'
  const tile =
    tone === 'positive'
      ? 'bg-emerald-50 dark:bg-emerald-950'
      : tone === 'warning'
        ? 'bg-amber-50 dark:bg-amber-950'
        : tone === 'neutral'
          ? 'bg-mist dark:bg-surfaceDark-2'
          : 'bg-blue-50 dark:bg-surfaceDark-2'
  const iconTone =
    tone === 'positive'
      ? dark
        ? '#34D399'
        : '#047857'
      : tone === 'warning'
        ? dark
          ? '#FBBF24'
          : '#9A5B00'
        : tone === 'neutral'
          ? dark
            ? '#A6AFC7'
            : '#4A4F6E'
          : dark
            ? '#8E93FF'
            : '#3A3FE4'
  return (
    <Card className="min-w-[160px] flex-1">
      <View className="flex-row items-start justify-between gap-2">
        <Text className="flex-1 text-xs font-bold uppercase tracking-[0.8px] text-textMuted dark:text-textOnDark2">
          {label}
        </Text>
        {icon === undefined ? null : (
          <View className={`h-9 w-9 items-center justify-center rounded-tile ${tile}`}>
            {tintIcon(icon, iconTone)}
          </View>
        )}
      </View>
      <Text className="mt-2 text-2xl font-bold text-ink dark:text-textOnDark">{value}</Text>
      {hint === undefined && delta === undefined ? null : (
        <Text className="mt-1 text-xs text-text2 dark:text-textOnDark2">
          {delta === undefined ? '' : `${delta} · `}
          {hint ?? ''}
        </Text>
      )}
    </Card>
  )
}

type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

const badgeClasses: Record<BadgeTone, string> = {
  success: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  warning: 'bg-amber-50 text-amberText dark:bg-amber-950 dark:text-amber-200',
  danger: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-200',
  info: 'bg-blue-50 text-blue-700 dark:bg-surfaceDark-2 dark:text-linkOnDark',
  neutral: 'bg-mist text-text2 dark:bg-surfaceDark-2 dark:text-textOnDark2',
}

const badgeGlyph: Record<BadgeTone, string> = {
  success: '✓',
  warning: '!',
  danger: '×',
  info: 'i',
  neutral: '•',
}

/** Status always carries colour + icon + text, never colour alone. */
export function StatusBadge({
  label,
  tone = 'neutral',
}: {
  readonly label: string
  readonly tone?: BadgeTone
}): ReactNode {
  return (
    <View
      className={`flex-row items-center gap-1.5 self-start rounded-pill px-2.5 py-1 ${badgeClasses[tone]}`}
    >
      <Text className="text-[11px] font-bold">{badgeGlyph[tone]}</Text>
      <Text className="text-xs font-semibold">{label}</Text>
    </View>
  )
}

export const Badge = StatusBadge

export function SectionTitle({
  title,
  hint,
  action,
}: {
  readonly title: string
  readonly hint?: string
  readonly action?: ReactNode
}): ReactNode {
  return (
    <View className="mb-4 flex-row items-start justify-between gap-3">
      <View className="min-w-0 flex-1">
        <Text className="text-lg font-bold text-ink dark:text-textOnDark">{title}</Text>
        {hint === undefined ? null : (
          <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">{hint}</Text>
        )}
      </View>
      {action}
    </View>
  )
}

export function Screen({
  children,
  scroll = true,
}: {
  readonly children: ReactNode
  readonly scroll?: boolean
}): ReactNode {
  if (!scroll) {
    return (
      <View className="flex-1 gap-4 bg-mist px-4 py-5 pb-24 dark:bg-surfaceDark-0">{children}</View>
    )
  }
  return (
    <ScrollView
      className="flex-1 bg-mist dark:bg-surfaceDark-0"
      contentContainerStyle={{ gap: 16, padding: 16, paddingBottom: 112 }}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  )
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  readonly title: string
  readonly message: string
  readonly actionLabel?: string
  readonly onAction?: () => void
}): ReactNode {
  return (
    <View className="items-center rounded-card border border-line bg-white px-6 py-10 dark:border-lineDark dark:bg-surfaceDark-1">
      <View className="mb-4 h-14 w-14 items-center justify-center rounded-tile bg-blue-50 dark:bg-surfaceDark-2">
        <Text className="text-2xl font-bold text-blue-600 dark:text-linkOnDark">M</Text>
      </View>
      <Text className="text-center text-base font-semibold text-ink dark:text-textOnDark">
        {title}
      </Text>
      <Text className="mt-2 text-center text-sm text-text2 dark:text-textOnDark2">{message}</Text>
      {actionLabel === undefined || onAction === undefined ? null : (
        <View className="mt-5 w-full max-w-xs">
          <Button label={actionLabel} onPress={onAction} fullWidth />
        </View>
      )}
    </View>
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
    <Card className="border-red-200 dark:border-red-900">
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
  readonly render: (row: T) => ReactNode
  readonly flex?: number
  readonly minWidth?: number
  readonly nowrap?: boolean
}

/** Responsive data table: table on >= md screens, card list on phones. */
export function DataTable<T>({
  columns,
  rows,
  emptyTitle,
  emptyMessage,
  emptyActionLabel,
  onEmptyAction,
  keyOf,
}: {
  readonly columns: readonly Column<T>[]
  readonly rows: readonly T[]
  readonly emptyTitle: string
  readonly emptyMessage: string
  readonly emptyActionLabel?: string
  readonly onEmptyAction?: () => void
  readonly keyOf: (row: T) => string
}): ReactNode {
  const { width } = useWindowDimensions()
  if (rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        message={emptyMessage}
        {...(emptyActionLabel === undefined ? {} : { actionLabel: emptyActionLabel })}
        {...(onEmptyAction === undefined ? {} : { onAction: onEmptyAction })}
      />
    )
  }
  if (width < 768) {
    const first = columns[0]
    const rest = columns.slice(1)
    return (
      <View className="gap-3">
        {rows.map((row) => (
          <View
            key={keyOf(row)}
            className="rounded-control border border-line bg-white p-4 shadow-sm dark:border-lineDark dark:bg-surfaceDark-2 dark:shadow-none"
          >
            {first === undefined ? null : (
              <View className="mb-2">
                <Text className="text-[11px] font-bold uppercase tracking-wide text-textMuted dark:text-textOnDark2">
                  {first.title}
                </Text>
                <View className="mt-1">
                  {renderCell(
                    first.render(row),
                    'text-sm font-semibold text-ink dark:text-white',
                    2,
                  )}
                </View>
              </View>
            )}
            <View className="gap-2 border-t border-line pt-2 dark:border-lineDark">
              {rest.map((column) => (
                <View key={column.key} className="flex-row items-center justify-between gap-3">
                  <Text className="text-xs text-textMuted dark:text-textOnDark2">
                    {column.title}
                  </Text>
                  <View className="flex-1 items-end">
                    {renderCell(
                      column.render(row),
                      'text-right text-sm text-ink dark:text-textOnDark',
                      2,
                    )}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
    )
  }
  return (
    <View className="w-full overflow-hidden rounded-card border border-line bg-white shadow-tinted dark:border-lineDark dark:bg-surfaceDark-1 dark:shadow-none">
      <View className="w-full flex-row bg-blue-50 px-4 py-3 dark:bg-surfaceDark-2">
        {columns.map((column) => (
          <View
            key={column.key}
            style={{ flex: column.flex ?? 1, minWidth: column.minWidth ?? 72 }}
            className="px-2"
          >
            <Text
              numberOfLines={1}
              className="text-[11px] font-bold uppercase tracking-wide text-blue-700 dark:text-textOnDark2"
            >
              {column.title}
            </Text>
          </View>
        ))}
      </View>
      {rows.map((row) => (
        <View
          key={keyOf(row)}
          className="w-full flex-row items-center border-t border-line px-4 py-3 dark:border-lineDark"
        >
          {columns.map((column) => (
            <View
              key={column.key}
              style={{ flex: column.flex ?? 1, minWidth: column.minWidth ?? 72 }}
              className="px-2"
            >
              {renderCell(
                column.render(row),
                'text-sm text-ink dark:text-textOnDark',
                column.nowrap === true ? 1 : 2,
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

export function ProgressBar({
  value,
  label,
  trailing,
}: {
  readonly value: number
  readonly label: string
  readonly trailing?: string
}): ReactNode {
  const percent = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between gap-2">
        <Text numberOfLines={1} className="flex-1 text-sm text-ink dark:text-textOnDark">
          {label}
        </Text>
        {trailing === undefined ? null : (
          <Text className="text-xs font-semibold text-text2 dark:text-textOnDark2">{trailing}</Text>
        )}
      </View>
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
  leading,
  onPress,
}: {
  readonly title: string
  readonly subtitle?: string
  readonly trailing?: ReactNode
  readonly leading?: ReactNode
  readonly onPress?: () => void
}): ReactNode {
  const content = (
    <View className="flex-row items-center gap-3 border-t border-line py-3 first:border-t-0 dark:border-lineDark">
      {leading}
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-semibold text-ink dark:text-textOnDark">{title}</Text>
        {subtitle === undefined ? null : (
          <Text className="mt-0.5 text-xs text-text2 dark:text-textOnDark2">{subtitle}</Text>
        )}
      </View>
      {trailing === undefined ? null : (
        <View className="items-end">
          {renderCell(
            trailing,
            'text-right text-sm font-semibold text-ink dark:text-textOnDark',
            2,
          )}
        </View>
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

export function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  readonly visible: boolean
  readonly title: string
  readonly onClose: () => void
  readonly children: ReactNode
}): ReactNode {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-ink/60 md:items-center md:justify-center">
        <Pressable className="absolute inset-0" onPress={onClose} accessibilityLabel="close" />
        <View className="max-h-[88%] w-full rounded-t-card border-t border-line bg-white p-5 dark:border-lineDark dark:bg-surfaceDark-1 md:max-w-xl md:rounded-card md:border">
          <View className="mb-3 h-1 w-10 self-center rounded-pill bg-line dark:bg-lineDark md:hidden" />
          <View className="mb-4 flex-row items-center justify-between gap-3">
            <Text className="flex-1 text-lg font-bold text-ink dark:text-textOnDark">{title}</Text>
            <IconButton
              label="close"
              icon={<Text className="text-lg text-text2 dark:text-textOnDark">×</Text>}
              onPress={onClose}
            />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 12, paddingBottom: 16 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  keyboardType,
  multiline = false,
  secureTextEntry = false,
  autoCapitalize = 'sentences',
  editable = true,
  hint,
}: {
  readonly label: string
  readonly value: string
  readonly onChangeText: (value: string) => void
  readonly placeholder?: string
  readonly error?: string
  readonly keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'phone-pad' | 'email-address'
  readonly multiline?: boolean
  readonly secureTextEntry?: boolean
  readonly autoCapitalize?: 'none' | 'sentences' | 'words'
  readonly editable?: boolean
  readonly hint?: string
}): ReactNode {
  const [focused, setFocused] = useState(false)
  const dark = useColorScheme() === 'dark'
  return (
    <View className="gap-1.5">
      <Text className="text-sm font-semibold text-ink dark:text-textOnDark">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={dark ? '#8A94B0' : '#6B7090'}
        keyboardType={keyboardType}
        multiline={multiline}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        editable={editable}
        accessibilityLabel={label}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className={`min-h-12 rounded-control border bg-white px-3 py-2.5 text-sm text-ink dark:bg-surfaceDark-2 dark:text-textOnDark ${error === undefined ? (focused ? 'border-blue-500' : 'border-line dark:border-lineDark') : 'border-red-600'} ${multiline ? 'min-h-24' : ''}`}
        selectionColor="#3A3FE4"
      />
      {error === undefined ? null : (
        <Text className="text-xs text-red-700 dark:text-red-300">{error}</Text>
      )}
      {hint === undefined ? null : (
        <Text className="text-xs text-text2 dark:text-textOnDark2">{hint}</Text>
      )}
    </View>
  )
}

export function ChoiceGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  labelFor,
}: {
  readonly label?: string
  readonly value: T
  readonly options: readonly T[]
  readonly onChange: (value: T) => void
  readonly labelFor?: (option: T) => string
}): ReactNode {
  return (
    <View className="gap-2">
      {label === undefined ? null : (
        <Text className="text-sm font-semibold text-ink dark:text-textOnDark">{label}</Text>
      )}
      <View className="flex-row flex-wrap gap-2">
        {options.map((option) => {
          const selected = option === value
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(option)}
              className={`min-h-10 justify-center rounded-pill border px-3.5 py-2 ${selected ? 'border-blue-500 bg-blue-500' : 'border-line bg-mist active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-2 dark:active:bg-surfaceDark-3'}`}
            >
              <Text
                className={`text-xs font-semibold ${selected ? 'text-white' : 'text-ink dark:text-textOnDark'}`}
              >
                {labelFor === undefined ? option : labelFor(option)}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  readonly label: string
  readonly hint?: string
  readonly value: boolean
  readonly onChange: (value: boolean) => void
}): ReactNode {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      onPress={() => onChange(!value)}
      className="flex-row items-center justify-between gap-3 rounded-control bg-mist px-3 py-3 dark:bg-surfaceDark-2"
    >
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-semibold text-ink dark:text-textOnDark">{label}</Text>
        {hint === undefined ? null : (
          <Text className="mt-0.5 text-xs text-text2 dark:text-textOnDark2">{hint}</Text>
        )}
      </View>
      <View
        className={`h-6 w-11 justify-center rounded-pill px-1 ${value ? 'bg-blue-500' : 'bg-textMuted dark:bg-surfaceDark-3'}`}
      >
        <View className={`h-4 w-4 rounded-pill bg-white ${value ? 'self-end' : 'self-start'}`} />
      </View>
    </Pressable>
  )
}

export function Avatar({
  initials,
  size = 36,
}: {
  readonly initials: string
  readonly size?: number
}): ReactNode {
  return (
    <View
      style={{ width: size, height: size }}
      className="items-center justify-center rounded-pill bg-blue-100 dark:bg-surfaceDark-3"
    >
      <Text className="text-xs font-bold text-blue-700 dark:text-linkOnDark">{initials}</Text>
    </View>
  )
}

export function Divider({ className = '' }: { readonly className?: string }): ReactNode {
  return <View className={`h-px w-full bg-line dark:bg-lineDark ${className}`} />
}

export function Skeleton({ style }: { readonly style?: StyleProp<ViewStyle> }): ReactNode {
  return <View style={style} className="rounded-tile bg-blue-100/70 dark:bg-surfaceDark-2" />
}
