import { Stack } from 'expo-router'
import { useLocale } from '../../../../src/state/locale'

export default function SettingsLayout() {
  const { t } = useLocale()
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('settings.title') }} />
      <Stack.Screen name="notes" options={{ title: t('notes.title') }} />
    </Stack>
  )
}
