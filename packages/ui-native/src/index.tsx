/** React Native primitives sharing the managie.ma design tokens. */
import { themes, radius, spacing, typography, type ThemeMode } from '@managie/design-tokens'
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps, type ViewProps } from 'react-native'
import type { ReactNode } from 'react'

export { themes, radius, spacing, typography }
export type { ThemeMode }

export function useTheme(mode: ThemeMode) {
  const c = themes[mode]
  return {
    colors: c,
    radius,
    spacing,
    text: {
      heading: { fontFamily: typography.heading, fontWeight: '600' as const, color: c.text },
      body: { fontFamily: typography.body, color: c.text },
      muted: { fontFamily: typography.body, color: c.textMuted },
    },
  }
}

export function Screen({ children, style, mode = 'light', ...rest }: ViewProps & { mode?: ThemeMode }) {
  return (
    <View style={[{ flex: 1, backgroundColor: themes[mode].bg }, style]} {...rest}>
      {children}
    </View>
  )
}

export function AppText({
  variant = 'body',
  mode = 'light',
  style,
  children,
  ...rest
}: TextProps & { variant?: 'heading' | 'body' | 'muted' | 'overline'; mode?: ThemeMode; children?: ReactNode }) {
  const t = useTheme(mode)
  const base = variant === 'heading' ? t.text.heading : variant === 'muted' ? t.text.muted : t.text.body
  return (
    <Text style={[base, variant === 'heading' && { fontSize: 24 }, variant === 'overline' && { ...t.text.muted, textTransform: 'uppercase', letterSpacing: 1.2, fontSize: 12 }, style]} {...rest}>
      {children}
    </Text>
  )
}

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  disabled,
  mode = 'light',
  icon,
}: {
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  disabled?: boolean
  mode?: ThemeMode
  icon?: ReactNode
}) {
  const c = themes[mode]
  const background = variant === 'primary' ? c.primary : variant === 'danger' ? c.danger : variant === 'secondary' ? c.surfaceAlt : 'transparent'
  const textColor = variant === 'primary' ? c.onPrimary : variant === 'danger' ? '#FFFFFF' : c.text
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: disabled ? 0.5 : pressed ? 0.85 : 1, borderColor: c.border, borderWidth: variant === 'secondary' ? StyleSheet.hairlineWidth : 0 },
      ]}
    >
      {icon}
      <Text style={{ color: textColor, fontWeight: '600', fontSize: 16 }}>{label}</Text>
    </Pressable>
  )
}

export function AppInput({ mode = 'light', style, ...rest }: TextInputProps & { mode?: ThemeMode }) {
  const c = themes[mode]
  return (
    <TextInput
      placeholderTextColor={c.textMuted}
      style={[{ borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, backgroundColor: c.surface, color: c.text, paddingHorizontal: 14, minHeight: 48, fontSize: 16 }, style]}
      {...rest}
    />
  )
}

export function Card({ children, mode = 'light', style, ...rest }: ViewProps & { mode?: ThemeMode; children?: ReactNode }) {
  const c = themes[mode]
  return (
    <View style={[{ backgroundColor: c.surface, borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, padding: 16 }, style]} {...rest}>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: radius.pill,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
})
