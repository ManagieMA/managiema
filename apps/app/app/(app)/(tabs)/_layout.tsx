import { Tabs } from 'expo-router'
import {
  BarChart3,
  Home,
  MoreHorizontal,
  PackageSearch,
  ReceiptText,
  ShoppingCart,
} from 'lucide-react-native'
import { View, useWindowDimensions } from 'react-native'
import { useLocale } from '../../../src/state/locale'

export default function TabsLayout() {
  const { width } = useWindowDimensions()
  const { t } = useLocale()
  const wide = width >= 1024
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: wide
          ? { display: 'none' }
          : {
              height: 70,
              paddingTop: 6,
              paddingBottom: 8,
              borderTopColor: 'rgba(14,19,48,0.10)',
              backgroundColor: '#FFFFFF',
            },
        tabBarActiveTintColor: '#3A3FE4',
        tabBarInactiveTintColor: '#6B7090',
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t('nav.overview'),
          tabBarIcon: ({ color }) => <Home size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="pos"
        options={{
          title: t('nav.pos'),
          tabBarIcon: () => (
            <View className="-mt-5 h-12 w-12 items-center justify-center rounded-pill bg-blue-500 shadow-tinted">
              <ShoppingCart size={22} color="#FFFFFF" />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="stock"
        options={{
          title: t('nav.stock'),
          tabBarIcon: ({ color }) => <PackageSearch size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="sales"
        options={{
          title: t('nav.sales'),
          tabBarIcon: ({ color }) => <ReceiptText size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t('nav.more'),
          tabBarIcon: ({ color }) => <MoreHorizontal size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          href: null,
          title: t('nav.reports'),
          tabBarIcon: ({ color }) => <BarChart3 size={22} color={color} />,
        }}
      />
      <Tabs.Screen name="settings" options={{ href: null }} />
    </Tabs>
  )
}
