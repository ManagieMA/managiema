import { Tabs } from 'expo-router'
import { Text, useWindowDimensions } from 'react-native'
import { useLocale } from '../../../src/state/locale'

export default function TabsLayout() {
  const { width } = useWindowDimensions()
  const { t } = useLocale()
  const wide = width >= 1024
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { display: wide ? 'none' : 'flex' },
        tabBarActiveTintColor: '#3A3FE4',
        tabBarInactiveTintColor: '#6B7090',
      }}
    >
      <Tabs.Screen
        name="home"
        options={{ title: t('nav.overview'), tabBarIcon: () => <Text>⌂</Text> }}
      />
      <Tabs.Screen
        name="stock"
        options={{ title: t('nav.inventory'), tabBarIcon: () => <Text>▤</Text> }}
      />
      <Tabs.Screen
        name="sales"
        options={{ title: t('nav.sales'), tabBarIcon: () => <Text>◫</Text> }}
      />
      <Tabs.Screen
        name="reports"
        options={{ title: t('nav.reports'), tabBarIcon: () => <Text>▥</Text> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: t('nav.settings'), tabBarIcon: () => <Text>⚙</Text> }}
      />
    </Tabs>
  )
}
