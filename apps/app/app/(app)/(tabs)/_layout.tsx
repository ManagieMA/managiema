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
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { tapFeedback } from '../../../src/lib/haptics'
import { useDarkMode } from '../../../src/state/appearance'
import { useLocale } from '../../../src/state/locale'

function TabIcon({
  focused,
  children,
}: {
  readonly focused: boolean
  readonly children: ReactNode
}): ReactNode {
  const scale = useSharedValue(focused ? 1.08 : 1)
  useEffect(() => {
    scale.value = withSpring(focused ? 1.08 : 1, { damping: 16, stiffness: 180 })
  }, [focused, scale])
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  return <Animated.View style={style}>{children}</Animated.View>
}

export default function TabsLayout() {
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const dark = useDarkMode()
  const { t } = useLocale()
  const wide = width >= 1024
  const background = dark ? '#161922' : '#FFFFFF'
  const border = dark ? 'rgba(255,255,255,0.08)' : 'rgba(14,19,48,0.08)'
  return (
    <Tabs
      screenListeners={{ tabPress: () => tapFeedback() }}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: dark ? '#0F1117' : '#F4F5FB' },
        tabBarStyle: wide
          ? { display: 'none' }
          : {
              height: 62 + Math.max(insets.bottom, 8),
              paddingTop: 8,
              paddingBottom: Math.max(insets.bottom, 8),
              borderTopColor: border,
              backgroundColor: background,
              elevation: 0,
            },
        tabBarActiveTintColor: dark ? '#9AA0FF' : '#3A3FE4',
        tabBarInactiveTintColor: dark ? '#8A93AB' : '#6B7090',
        tabBarActiveBackgroundColor: dark ? 'rgba(154, 160, 255, 0.12)' : 'rgba(58, 63, 228, 0.08)',
        tabBarInactiveBackgroundColor: 'transparent',
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t('nav.overview'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused}>
              <Home size={22} color={color} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="pos"
        options={{
          title: t('nav.pos'),
          tabBarIcon: ({ focused }) => (
            <TabIcon focused={focused}>
              <View className="-mt-5 h-12 w-12 items-center justify-center rounded-pill border-2 border-white bg-blue-500 shadow-tinted dark:border-surfaceDark-1 dark:shadow-none">
                <ShoppingCart size={22} color="#FFFFFF" />
              </View>
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="stock"
        options={{
          title: t('nav.stock'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused}>
              <PackageSearch size={22} color={color} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="sales"
        options={{
          title: t('nav.sales'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused}>
              <ReceiptText size={22} color={color} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t('nav.more'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused}>
              <MoreHorizontal size={22} color={color} />
            </TabIcon>
          ),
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
