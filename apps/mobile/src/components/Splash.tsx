import { ActivityIndicator, Image, StyleSheet, View } from 'react-native'
import { useAppTheme } from '@/state/theme'
import { Txt } from './ui'

export function Splash({ label = 'managie.ma' }: { label?: string }) {
  const { colors } = useAppTheme()
  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <Image source={require('../../assets/icon-512.png')} style={styles.logo} resizeMode="contain" accessibilityLabel="managie.ma" />
      <Txt variant="heading">{label}</Txt>
      <ActivityIndicator color={colors.primary} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  logo: { width: 64, height: 64 },
})
