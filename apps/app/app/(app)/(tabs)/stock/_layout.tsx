import { Stack } from 'expo-router'
import { useLocale } from '../../../../src/state/locale'

export default function StockLayout() {
  const { t } = useLocale()
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" options={{ title: t('nav.inventory') }} />
      <Stack.Screen name="products" options={{ title: t('nav.products') }} />
      <Stack.Screen name="categories" options={{ title: t('nav.categories') }} />
      <Stack.Screen name="suppliers" options={{ title: t('nav.suppliers') }} />
      <Stack.Screen name="movements" options={{ title: t('nav.movements') }} />
      <Stack.Screen name="alerts" options={{ title: t('nav.alerts') }} />
    </Stack>
  )
}
