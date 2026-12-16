import { Stack } from 'expo-router'
import { useLocale } from '../../../../src/state/locale'

export default function SalesLayout() {
  const { t } = useLocale()
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" options={{ title: t('nav.sales') }} />
      <Stack.Screen name="customers" options={{ title: t('nav.customers') }} />
      <Stack.Screen name="invoices" options={{ title: t('nav.invoices') }} />
    </Stack>
  )
}
