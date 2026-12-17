import {
  Children,
  Fragment,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type RefreshControlProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react-native'
import type { ThemeColors } from '@managie/design-tokens'
import { useAppTheme } from '@/state/theme'
import { useI18n } from '@/state/i18n'

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info'

/** Width used to frame the mobile app when exported/previewed on the web. */
export const SHELL_MAX_WIDTH = 460
const SHEET_BREAKPOINT = 720
const SHEET_RADIUS = 26

export function toneColors(colors: ThemeColors, tone: Tone): { bg: string; fg: string } {
  switch (tone) {
    case 'primary':
      return { bg: colors.primary, fg: colors.onPrimary }
    case 'success':
      return { bg: colors.successBg, fg: colors.success }
    case 'warning':
      return { bg: colors.warningBg, fg: colors.warning }
    case 'danger':
      return { bg: colors.dangerBg, fg: colors.danger }
    case 'info':
      return { bg: colors.infoBg, fg: colors.link }
    default:
      return { bg: colors.surfaceAlt, fg: colors.text2 }
  }
}

const monoFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
})

function useSheetLayout() {
  const { width, height } = useWindowDimensions()
  const effectiveWidth = Platform.OS === 'web' ? Math.min(width, SHELL_MAX_WIDTH) : width
  return {
    width,
    height,
    sheet: effectiveWidth < SHEET_BREAKPOINT,
    modalWidth: sheetWidth(effectiveWidth),
  }
}

function sheetWidth(effectiveWidth: number) {
  return Math.max(0, Math.min(SHEET_MAX_WIDTH, effectiveWidth))
}

const SHEET_MAX_WIDTH = SHELL_MAX_WIDTH

function shadowStyle(colors: ThemeColors): ViewStyle {
  return {
    shadowColor: colors.shadow,
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 24,
  }
}

function Grabber() {
  const { colors } = useAppTheme()
  return (
    <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 4 }}>
      <View style={{ width: 38, height: 5, borderRadius: 999, backgroundColor: colors.textMuted, opacity: 0.35 }} />
    </View>
  )
}

function useSheetDrag(enabled: boolean, visible: boolean, onClose: () => void) {
  const translateY = useRef(new Animated.Value(0)).current
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (visible) translateY.setValue(0)
  }, [visible, translateY])
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) => enabled && gesture.dy > 5 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_event, gesture) => {
          translateY.setValue(Math.max(0, gesture.dy))
        },
        onPanResponderRelease: (_event, gesture) => {
          if (gesture.dy > 110 || gesture.vy > 1.1) {
            translateY.setValue(0)
            closeRef.current()
          } else {
            Animated.spring(translateY, { toValue: 0, bounciness: 0, speed: 18, useNativeDriver: Platform.OS !== 'web' }).start()
          }
        },
        onPanResponderTerminate: () => {
          translateY.setValue(0)
        },
      }),
    [enabled, translateY],
  )
  return { translateY, panHandlers: panResponder.panHandlers }
}

function flattenFooter(node: ReactNode): ReactNode[] {
  const out: ReactNode[] = []
  Children.forEach(node, (child) => {
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      out.push(...flattenFooter(child.props.children))
    } else if (child !== null && child !== undefined && child !== false && child !== true) {
      out.push(child)
    }
  })
  return out
}

type TxtVariant = 'title' | 'heading' | 'body' | 'small' | 'tiny' | 'label' | 'muted' | 'overline'

export function Txt({
  variant = 'body',
  color,
  weight,
  size,
  center,
  right,
  mono,
  style,
  children,
  ...rest
}: TextProps & {
  variant?: TxtVariant
  color?: string | undefined
  weight?: TextStyle['fontWeight'] | undefined
  size?: number | undefined
  center?: boolean
  right?: boolean
  mono?: boolean
}) {
  const { colors } = useAppTheme()
  const base: TextStyle =
    variant === 'title'
      ? { fontSize: 26, fontWeight: '800', letterSpacing: -0.6, color: colors.text }
      : variant === 'heading'
        ? { fontSize: 18, fontWeight: '700', letterSpacing: -0.3, color: colors.text }
        : variant === 'overline'
          ? { fontSize: 11, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase', color: colors.textMuted }
          : variant === 'label'
            ? { fontSize: 13, fontWeight: '600', color: colors.text2 }
            : variant === 'muted'
              ? { fontSize: 14, color: colors.text2 }
              : variant === 'small'
                ? { fontSize: 13, color: colors.text2 }
                : variant === 'tiny'
                  ? { fontSize: 11, color: colors.textMuted }
                  : { fontSize: 15, color: colors.text }
  return (
    <Text
      {...rest}
      style={[
        base,
        color ? { color } : null,
        weight ? { fontWeight: weight } : null,
        size ? { fontSize: size } : null,
        center ? { textAlign: 'center' } : null,
        right ? { textAlign: 'right' } : null,
        mono ? { fontFamily: monoFont } : null,
        style,
      ]}
    >
      {children}
    </Text>
  )
}

export function Card({
  children,
  style,
  padded = true,
  ...rest
}: {
  children?: ReactNode
  style?: StyleProp<ViewStyle>
  padded?: boolean
} & Omit<ComponentProps<typeof View>, 'style' | 'children'>) {
  const { colors, radius, spacing } = useAppTheme()
  return (
    <View
      {...rest}
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: radius.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          padding: padded ? spacing[4] : 0,
          gap: spacing[3],
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled,
  loading,
  fullWidth,
  style,
  accessibilityLabel,
}: {
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
  disabled?: boolean
  loading?: boolean
  fullWidth?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}) {
  const { colors, radius, resolved } = useAppTheme()
  const background =
    variant === 'primary'
      ? colors.primary
      : variant === 'danger'
        ? colors.danger
        : variant === 'secondary'
          ? colors.surface
          : colors.surfaceAlt
  const foreground =
    variant === 'primary'
      ? colors.onPrimary
      : variant === 'danger'
        ? resolved === 'dark'
          ? '#1B0B0E'
          : '#FFFFFF'
        : variant === 'secondary'
          ? colors.text
          : colors.link
  const height = size === 'lg' ? 54 : size === 'sm' ? 40 : 48
  const paddingHorizontal = size === 'sm' ? 14 : size === 'md' ? 18 : 22
  const fontSize = size === 'sm' ? 13 : size === 'lg' ? 16 : 15
  const inactive = Boolean(disabled || loading)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
      disabled={inactive}
      onPress={onPress}
      android_ripple={{
        color: variant === 'primary' || variant === 'danger' ? 'rgba(255,255,255,0.28)' : colors.border,
        borderless: false,
      }}
      style={({ pressed }) => [
        {
          minHeight: height,
          paddingHorizontal,
          paddingVertical: size === 'sm' ? 7 : 10,
          borderRadius: radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          backgroundColor: background,
          borderWidth: variant === 'secondary' ? StyleSheet.hairlineWidth : 0,
          borderColor: colors.border,
          opacity: inactive ? 0.45 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed && !inactive ? 0.975 : 1 }],
          alignSelf: fullWidth ? 'stretch' : 'auto',
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={foreground} /> : icon}
      <Text style={{ color: foreground, fontWeight: '700', fontSize, letterSpacing: 0.1 }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  )
}

export function IconButton({
  icon,
  label,
  onPress,
  variant = 'ghost',
  disabled,
}: {
  icon: ReactNode
  label: string
  onPress: () => void
  variant?: 'ghost' | 'secondary'
  disabled?: boolean
}) {
  const { colors, radius } = useAppTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={7}
      android_ripple={{ color: colors.border, borderless: true, radius: 22 }}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: variant === 'secondary' ? colors.surfaceAlt : pressed ? colors.surfaceAlt : 'transparent',
        opacity: disabled ? 0.4 : pressed ? 0.72 : 1,
        transform: [{ scale: pressed && !disabled ? 0.94 : 1 }],
        overflow: 'hidden',
      })}
    >
      {icon}
    </Pressable>
  )
}

export function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: ReactNode }) {
  const { colors } = useAppTheme()
  const c = toneColors(colors, tone)
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: c.bg,
      }}
    >
      {icon}
      <Text style={{ color: c.fg, fontSize: 11, fontWeight: '700' }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

export function Divider() {
  const { colors } = useAppTheme()
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />
}

export function SectionTitle({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="heading">{title}</Txt>
        {hint ? <Txt variant="small">{hint}</Txt> : null}
      </View>
      {action}
    </View>
  )
}

export function InlineAlert({ tone = 'danger', children, action }: { tone?: Tone; children: ReactNode; action?: ReactNode }) {
  const { colors, radius } = useAppTheme()
  const c = toneColors(colors, tone)
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 11,
        borderRadius: radius.md,
        backgroundColor: c.bg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: c.fg,
      }}
    >
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Txt size={13} weight="600" color={c.fg}>{children}</Txt> : children}</View>
      {action}
    </View>
  )
}

export function LoadingState({ label }: { label?: string }) {
  const { colors } = useAppTheme()
  return (
    <View style={{ paddingVertical: 40, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
      <ActivityIndicator color={colors.primary} />
      {label ? <Txt variant="small">{label}</Txt> : null}
    </View>
  )
}

export function EmptyState({ title, description, icon, action }: { title: string; description?: string; icon?: ReactNode; action?: ReactNode }) {
  const { colors } = useAppTheme()
  return (
    <View style={{ alignItems: 'center', paddingVertical: 28, paddingHorizontal: 16, gap: 8 }}>
      {icon ? (
        <View style={{ width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.infoBg }}>{icon}</View>
      ) : null}
      <Txt variant="heading" center>
        {title}
      </Txt>
      {description ? (
        <Txt variant="small" center>
          {description}
        </Txt>
      ) : null}
      {action ? <View style={{ marginTop: 6 }}>{action}</View> : null}
    </View>
  )
}

export function KeyValueRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
      <Txt variant="small" style={{ flex: 1 }}>
        {label}
      </Txt>
      <Txt variant={strong ? 'body' : 'small'} weight={strong ? '700' : '600'} mono style={{ textAlign: 'right' }}>
        {value}
      </Txt>
    </View>
  )
}

export function BarRow({ label, value, ratio }: { label: string; value: string; ratio: number }) {
  const { colors } = useAppTheme()
  return (
    <View style={{ gap: 5 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
        <Txt size={13} style={{ flex: 1 }} numberOfLines={1}>
          {label}
        </Txt>
        <Txt size={13} mono weight="600">
          {value}
        </Txt>
      </View>
      <View style={{ height: 7, borderRadius: 999, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
        <View style={{ height: 7, width: `${Math.max(4, Math.min(100, Math.round(ratio * 100)))}%`, backgroundColor: colors.primary, borderRadius: 999 }} />
      </View>
    </View>
  )
}

export function TextField({
  label,
  value,
  onChangeText,
  error,
  hint,
  required,
  multiline,
  style,
  ...rest
}: TextInputProps & {
  label?: string
  error?: string | null
  hint?: string
  required?: boolean
  containerStyle?: StyleProp<ViewStyle>
}) {
  const { colors, radius } = useAppTheme()
  const [focused, setFocused] = useState(false)
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Txt variant="label">
          {label}
          {required ? <Txt variant="label" color={colors.danger}> *</Txt> : null}
        </Txt>
      ) : null}
      <TextInput
        {...rest}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.primary}
        clearButtonMode={Platform.OS === 'ios' ? 'while-editing' : 'never'}
        underlineColorAndroid="transparent"
        onFocus={(event) => {
          setFocused(true)
          rest.onFocus?.(event)
        }}
        onBlur={(event) => {
          setFocused(false)
          rest.onBlur?.(event)
        }}
        style={[
          {
            minHeight: 48,
            borderWidth: 1,
            borderRadius: radius.md,
            borderColor: error ? colors.danger : focused ? colors.primary : colors.border,
            backgroundColor: colors.surfaceAlt,
            color: colors.text,
            paddingHorizontal: 14,
            paddingVertical: 11,
            fontSize: 15,
          },
          multiline ? { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 } : null,
          rest.editable === false ? { opacity: 0.6 } : null,
          style,
        ]}
      />
      {error ? (
        <Txt size={12} weight="600" color={colors.danger}>
          {error}
        </Txt>
      ) : hint ? (
        <Txt variant="tiny">{hint}</Txt>
      ) : null}
    </View>
  )
}

export interface Option {
  value: string
  label: string
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder,
  error,
  required,
  disabled,
}: {
  label?: string
  value: string
  options: readonly Option[]
  onChange: (value: string) => void
  placeholder?: string
  error?: string | null
  required?: boolean
  disabled?: boolean
}) {
  const { colors, radius, spacing } = useAppTheme()
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const { sheet, modalWidth } = useSheetLayout()
  const [open, setOpen] = useState(false)
  const { translateY, panHandlers } = useSheetDrag(sheet, open, () => setOpen(false))
  const selected = options.find((option) => option.value === value) ?? null
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Txt variant="label">
          {label}
          {required ? <Txt variant="label" color={colors.danger}> *</Txt> : null}
        </Txt>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ?? placeholder}
        accessibilityState={{ expanded: open, disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        android_ripple={{ color: colors.border }}
        style={{
          minHeight: 48,
          borderWidth: 1,
          borderRadius: radius.md,
          borderColor: error ? colors.danger : open ? colors.primary : colors.border,
          backgroundColor: colors.surfaceAlt,
          paddingHorizontal: 14,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          opacity: disabled ? 0.55 : 1,
          overflow: 'hidden',
        }}
      >
        <Txt size={15} color={selected ? colors.text : colors.textMuted} numberOfLines={1} style={{ flex: 1 }}>
          {selected?.label ?? placeholder ?? '—'}
        </Txt>
        <ChevronDown size={18} color={colors.textMuted} />
      </Pressable>
      {error ? (
        <Txt size={12} weight="600" color={colors.danger}>
          {error}
        </Txt>
      ) : null}
      <Modal visible={open} transparent animationType={sheet ? 'slide' : 'fade'} statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(6,8,16,0.5)',
            justifyContent: sheet ? 'flex-end' : 'center',
            alignItems: 'center',
          }}
        >
          <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={() => setOpen(false)} />
          <Animated.View
            style={[
              {
                width: '100%',
                maxWidth: sheet ? modalWidth : Math.min(420, modalWidth - 40),
                maxHeight: sheet ? '78%' : '70%',
                backgroundColor: colors.surface,
                overflow: 'hidden',
              },
              sheet
                ? { borderTopLeftRadius: SHEET_RADIUS, borderTopRightRadius: SHEET_RADIUS, paddingBottom: insets.bottom }
                : { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
              shadowStyle(colors),
              sheet ? { transform: [{ translateY }] } : null,
            ]}
          >
            <View {...(sheet ? panHandlers : {})}>
              {sheet ? <Grabber /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: spacing[4], paddingTop: sheet ? 4 : 12, paddingBottom: 12 }}>
                <Txt variant="heading" numberOfLines={1} style={{ flex: 1 }}>
                  {label ?? placeholder ?? ''}
                </Txt>
                <IconButton label={t('common.close')} icon={<X size={18} color={colors.text2} />} onPress={() => setOpen(false)} />
              </View>
            </View>
            <Divider />
            <ScrollView keyboardShouldPersistTaps="handled" bounces={false} showsVerticalScrollIndicator={false}>
              {options.length === 0 ? (
                <View style={{ padding: 18 }}>
                  <Txt variant="small">{t('common.emptyTitle')}</Txt>
                </View>
              ) : (
                options.map((option) => {
                  const active = option.value === value
                  return (
                    <Pressable
                      key={option.value || '__empty'}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        onChange(option.value)
                        setOpen(false)
                      }}
                      android_ripple={{ color: colors.border }}
                      style={({ pressed: itemPressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        minHeight: 52,
                        paddingHorizontal: spacing[4],
                        paddingVertical: 12,
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.border,
                        backgroundColor: itemPressed ? colors.surfaceAlt : active ? colors.infoBg : 'transparent',
                      })}
                    >
                      <Txt size={15} weight={active ? '700' : '400'} color={active ? colors.link : colors.text} style={{ flex: 1 }}>
                        {option.label}
                      </Txt>
                      {active ? <Check size={18} color={colors.link} /> : null}
                    </Pressable>
                  )
                })
              )}
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>
    </View>
  )
}

export function Chips({
  options,
  value,
  onChange,
  multipleValues,
  fill = false,
}: {
  options: readonly Option[]
  value: string
  onChange: (value: string) => void
  multipleValues?: readonly string[]
  fill?: boolean
}) {
  const { colors, radius } = useAppTheme()
  const selectedValues = multipleValues ?? [value]
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 3,
        padding: 3,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceAlt,
        alignSelf: fill ? 'stretch' : 'auto',
      }}
    >
      {options.map((option) => {
        const active = selectedValues.includes(option.value)
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            android_ripple={{ color: colors.border, borderless: false }}
            style={({ pressed }) => ({
              minHeight: 38,
              paddingHorizontal: 13,
              paddingVertical: 7,
              borderRadius: radius.sm + 1,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: active ? colors.surface : 'transparent',
              borderWidth: active ? StyleSheet.hairlineWidth : 0,
              borderColor: colors.border,
              opacity: pressed ? 0.72 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
              flex: fill ? 1 : undefined,
            })}
          >
            <Txt size={13} weight={active ? '700' : '600'} color={active ? colors.primary : colors.text2} numberOfLines={1}>
              {option.label}
            </Txt>
          </Pressable>
        )
      })}
    </View>
  )
}

export function Dialog({
  visible,
  title,
  description,
  onClose,
  children,
  footer,
  scroll = true,
}: {
  visible: boolean
  title: string
  description?: string | undefined
  onClose: () => void
  children?: ReactNode
  footer?: ReactNode
  scroll?: boolean
}) {
  const { colors, radius, spacing } = useAppTheme()
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  const { sheet, modalWidth } = useSheetLayout()
  const footerItems = flattenFooter(footer)
  const sheetPadding = Math.max(insets.bottom, 12)
  const { translateY, panHandlers } = useSheetDrag(sheet, visible, onClose)
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: spacing[4], paddingTop: sheet ? 4 : spacing[4], paddingBottom: spacing[3] }}>
      <View style={{ flex: 1, gap: 3 }}>
        <Txt variant="heading" numberOfLines={2}>
          {title}
        </Txt>
        {description ? <Txt variant="small">{description}</Txt> : null}
      </View>
      <IconButton label={t('common.close')} icon={<X size={18} color={colors.text2} />} onPress={onClose} />
    </View>
  )

  return (
    <Modal visible={visible} transparent animationType={sheet ? 'slide' : 'fade'} statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(6,8,16,0.5)',
            justifyContent: sheet ? 'flex-end' : 'center',
            alignItems: 'center',
          }}
        >
          <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={onClose} />
          <Animated.View
            style={[
              {
                width: '100%',
                maxWidth: sheet ? modalWidth : Math.min(520, modalWidth - 40),
                maxHeight: sheet ? '93%' : '88%',
                backgroundColor: colors.surface,
                overflow: 'hidden',
              },
              sheet
                ? { borderTopLeftRadius: SHEET_RADIUS, borderTopRightRadius: SHEET_RADIUS }
                : { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
              shadowStyle(colors),
              sheet ? { transform: [{ translateY }] } : null,
            ]}
          >
            {sheet ? (
              <View {...panHandlers}>
                <Grabber />
                {header}
              </View>
            ) : (
              header
            )}
            <Divider />
            {scroll ? (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                style={{ flexGrow: 0 }}
                contentContainerStyle={{ padding: spacing[4], gap: spacing[3] }}
              >
                {children}
              </ScrollView>
            ) : (
              <View style={{ padding: spacing[4], gap: spacing[3] }}>{children}</View>
            )}
            {footerItems.length > 0 ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingHorizontal: spacing[4],
                  paddingTop: spacing[3],
                  paddingBottom: sheet ? sheetPadding : spacing[4],
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: colors.border,
                }}
              >
                {footerItems.map((child, index) => (
                  <View key={index} style={sheet ? { flex: 1 } : { flexGrow: 1, flexShrink: 0 }}>
                    {child}
                  </View>
                ))}
              </View>
            ) : sheet ? (
              <View style={{ height: sheetPadding }} />
            ) : null}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

export function Page({
  title,
  subtitle,
  overline,
  back = false,
  right,
  children,
  scroll = true,
  contentStyle,
  refreshControl,
  footer,
}: {
  title: string
  subtitle?: string
  overline?: string
  back?: boolean
  right?: ReactNode
  children: ReactNode
  scroll?: boolean
  contentStyle?: StyleProp<ViewStyle>
  refreshControl?: React.ReactElement<RefreshControlProps>
  footer?: ReactNode
}) {
  const { colors, spacing } = useAppTheme()
  const { isRtl, t } = useI18n()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const header = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: spacing[4],
        paddingTop: spacing[2],
        paddingBottom: spacing[2],
      }}
    >
      {back ? (
        <View style={{ marginStart: -8 }}>
          <IconButton
            label={t('common.back')}
            icon={isRtl ? <ChevronRight size={24} color={colors.text} /> : <ChevronLeft size={24} color={colors.text} />}
            onPress={() => {
              if (router.canGoBack()) router.back()
              else router.replace('/home')
            }}
          />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 1 }}>
        {overline ? <Txt variant="overline">{overline}</Txt> : null}
        <Txt variant="title" numberOfLines={1}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt variant="small" numberOfLines={2}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right ? <View style={{ marginStart: 4, flexShrink: 0 }}>{right}</View> : null}
    </View>
  )
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        {header}
        {scroll ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[
              {
                width: '100%',
                paddingHorizontal: spacing[4],
                paddingTop: spacing[2],
                paddingBottom: insets.bottom + 32,
                gap: spacing[4],
              },
              contentStyle,
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            automaticallyAdjustKeyboardInsets
            contentInsetAdjustmentBehavior="never"
            showsVerticalScrollIndicator={false}
            bounces
            {...(refreshControl && Platform.OS !== 'web' ? { refreshControl } : {})}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, paddingHorizontal: spacing[4], paddingBottom: insets.bottom + 16, gap: spacing[3] }}>{children}</View>
        )}
        {footer}
      </View>
    </SafeAreaView>
  )
}

export function Refresh({ refreshing, onRefresh }: { refreshing: boolean; onRefresh: () => void }) {
  const { colors } = useAppTheme()
  return <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
}

type ToastTone = 'success' | 'error' | 'info'

interface ToastState {
  message: string
  tone: ToastTone
  id: number
}

interface ToastApi {
  success: (message: string) => void
  error: (message: string) => void
  info: (message: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors, radius } = useAppTheme()
  const insets = useSafeAreaInsets()
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const show = useCallback((message: string, tone: ToastTone) => {
    if (timer.current) clearTimeout(timer.current)
    const id = Date.now()
    setToast({ message, tone, id })
    timer.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current))
    }, 3200)
  }, [])

  const apiValue = useMemo<ToastApi>(
    () => ({
      success: (message) => show(message, 'success'),
      error: (message) => show(message, 'error'),
      info: (message) => show(message, 'info'),
    }),
    [show],
  )

  const background = toast?.tone === 'error' ? colors.danger : toast?.tone === 'success' ? colors.success : colors.text
  const foreground = toast?.tone === 'error' ? '#FFFFFF' : toast?.tone === 'success' ? (colors.bg === '#0B0D12' ? '#06140D' : '#FFFFFF') : colors.bg

  return (
    <ToastContext.Provider value={apiValue}>
      {children}
      {toast ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 84, alignItems: 'center', zIndex: 1000, paddingHorizontal: 16 }}>
          <View
            style={{
              width: '100%',
              maxWidth: SHELL_MAX_WIDTH - 32,
              paddingHorizontal: 16,
              paddingVertical: 13,
              borderRadius: radius.md,
              backgroundColor: background,
              shadowColor: '#000',
              shadowOpacity: 0.25,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 6 },
              elevation: 8,
            }}
          >
            <Txt size={14} weight="600" color={foreground}>
              {toast.message}
            </Txt>
          </View>
        </View>
      ) : null}
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
