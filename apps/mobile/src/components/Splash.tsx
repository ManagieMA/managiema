import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { useAppTheme } from '@/state/theme'
import { Txt } from './ui'

const MARK_XML =
  '<svg viewBox="0 0 80 72" xmlns="http://www.w3.org/2000/svg"><g transform="translate(-20 -24)"><path d="M60 52A14 14 0 0 1 88 52V82" fill="none" stroke="#FFB020" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 82V52A14 14 0 0 1 60 52V82" fill="none" stroke="#3A3FE4" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></g></svg>'

export function Splash({ label = 'managie.ma' }: { label?: string }) {
  const { colors } = useAppTheme()
  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={[styles.mark, { backgroundColor: colors.infoBg }]}>
        <SvgXml xml={MARK_XML} width={40} height={36} />
      </View>
      <Txt variant="heading">{label}</Txt>
      <ActivityIndicator color={colors.primary} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  mark: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
})
