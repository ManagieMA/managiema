import { Tabs, useRouter } from 'expo-router'
import {
  Home,
  MoreHorizontal,
  PackageSearch,
  ReceiptText,
  ShoppingCart,
} from 'lucide-react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Pressable, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { tapFeedback } from '../../../src/lib/haptics'
import { useDarkMode } from '../../../src/state/appearance'
import { useLocale } from '../../../src/state/locale'

const TAB_NAMES = ['home', 'pos', 'stock', 'sales', 'more']

function CustomTabBar(props: any): ReactNode {
  const { state } = props
  const router = useRouter()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const dark = useDarkMode()
  const { t } = useLocale()
  const wide = width >= 1024

  const visibleRoutes = state.routes.filter((route: any) => TAB_NAMES.includes(route.name))
  const activeRouteKey = state.routes[state.index]?.key
  const activeIndex = Math.max(
    0,
    visibleRoutes.findIndex((route: any) => route.key === activeRouteKey),
  )

  const layouts = useRef<{ x: number; width: number }[]>([]).current
  const indicatorX = useSharedValue(0)
  const indicatorWidth = useSharedValue(0)

  useEffect(() => {
    const layout = layouts[activeIndex]
    if (layout) {
      indicatorX.value = withSpring(layout.x, { damping: 18, stiffness: 200 })
      indicatorWidth.value = withSpring(layout.width, { damping: 18, stiffness: 200 })
    }
  }, [activeIndex, indicatorWidth, indicatorX, layouts])

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.value }],
    width: indicatorWidth.value,
  }))

  if (wide) return null

  const background = dark ? '#161922' : '#FFFFFF'
  const border = dark ? 'rgba(255,255,255,0.08)' : 'rgba(14,19,48,0.08)'
  const activeColor = dark ? '#9AA0FF' : '#3A3FE4'
  const inactiveColor = dark ? '#8A93AB' : '#6B7090'
  const indicatorColor = dark ? 'rgba(154, 160, 255, 0.14)' : 'rgba(58, 63, 228, 0.10)'

  const iconFor = (name: string, color: string) => {
    switch (name) {
      case 'home':
        return <Home size={22} color={color} />
      case 'pos':
        return (
          <View className="-mt-5 h-12 w-12 items-center justify-center rounded-pill border-2 border-white bg-blue-500 shadow-tinted dark:border-surfaceDark-1 dark:shadow-none">
            <ShoppingCart size={22} color="#FFFFFF" />
          </View>
        )
      case 'stock':
        return <PackageSearch size={22} color={color} />
      case 'sales':
        return <ReceiptText size={22} color={color} />
      case 'more':
        return <MoreHorizontal size={22} color={color} />
      default:
        return null
    }
  }

  const labelFor = (name: string): string => {
    switch (name) {
      case 'home':
        return t('nav.overview')
      case 'pos':
        return t('nav.pos')
      case 'stock':
        return t('nav.stock')
      case 'sales':
        return t('nav.sales')
      case 'more':
        return t('nav.more')
      default:
        return name
    }
  }

  return (
    <View
      style={{
        position: 'relative',
        flexDirection: 'row',
        height: 62 + Math.max(insets.bottom, 8),
        paddingTop: 8,
        paddingBottom: Math.max(insets.bottom, 8),
        borderTopWidth: 1,
        borderTopColor: border,
        backgroundColor: background,
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 6,
            bottom: Math.max(insets.bottom, 8),
            borderRadius: 999,
            backgroundColor: indicatorColor,
          },
          indicatorStyle,
        ]}
      />
      {visibleRoutes.map((route: any, index: number) => {
        const focused = index === activeIndex
        const color = focused ? activeColor : inactiveColor
        const onPress = () => {
          try {
            tapFeedback()
            const path = route.name === 'index' ? '/' : `/${route.name}`
            router.push(path as any)
          } catch (error) {
            console.error('tab press failed', error)
          }
        }
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            onPress={onPress}
            onLayout={(event) => {
              const { x, width: tabWidth } = event.nativeEvent.layout
              layouts[index] = { x, width: tabWidth }
              if (index === activeIndex) {
                indicatorX.value = x
                indicatorWidth.value = tabWidth
              }
            }}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
          >
            {iconFor(route.name, color)}
            {route.name !== 'pos' ? (
              <Text
                style={{
                  marginTop: 2,
                  fontSize: 11,
                  fontWeight: '600',
                  color,
                }}
              >
                {labelFor(route.name)}
              </Text>
            ) : null}
          </Pressable>
        )
      })}
    </View>
  )
}

export default function TabsLayout() {
  const dark = useDarkMode()
  const { t } = useLocale()
  return (
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: dark ? '#0F1117' : '#F4F5FB' },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen name="home" options={{ title: t('nav.overview') }} />
      <Tabs.Screen name="pos" options={{ title: t('nav.pos') }} />
      <Tabs.Screen name="stock" options={{ title: t('nav.stock') }} />
      <Tabs.Screen name="sales" options={{ title: t('nav.sales') }} />
      <Tabs.Screen name="more" options={{ title: t('nav.more') }} />
      <Tabs.Screen name="reports" options={{ href: null, title: t('nav.reports') }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
    </Tabs>
  )
}
