import { Tabs } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LayoutDashboard, Menu, Receipt, ShoppingCart, Warehouse } from 'lucide-react-native'
import { useI18n } from '@/state/i18n'
import { useAppTheme } from '@/state/theme'
import type { ComponentType } from 'react'

type TabIconProps = {
  color: string
  focused: boolean
}

function TabIcon({ icon: Icon, color, focused }: TabIconProps & { icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }> }) {
  const { colors } = useAppTheme()
  return (
    <View
      style={{
        width: 44,
        height: 26,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? colors.infoBg : 'transparent',
      }}
    >
      <Icon size={20} color={color} strokeWidth={focused ? 2.5 : 2} />
    </View>
  )
}

export default function TabsLayout() {
  const { t } = useI18n()
  const { colors, resolved } = useAppTheme()
  const insets = useSafeAreaInsets()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarAllowFontScaling: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          height: 64 + insets.bottom,
          paddingTop: 5,
          paddingBottom: insets.bottom > 0 ? insets.bottom : 5,
          elevation: 12,
          shadowColor: '#000',
          shadowOpacity: resolved === 'dark' ? 0.4 : 0.08,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: -4 },
        },
        tabBarLabelStyle: { fontSize: 11, lineHeight: 14, fontWeight: '700', marginTop: 1 },
        tabBarItemStyle: { paddingVertical: 0 },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t('nav.overview'),
          tabBarIcon: ({ color, focused }) => <TabIcon icon={LayoutDashboard} color={color as string} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="pos"
        options={{
          title: t('nav.pos'),
          tabBarIcon: ({ color, focused }) => <TabIcon icon={ShoppingCart} color={color as string} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="stock"
        options={{
          title: t('nav.inventory'),
          tabBarIcon: ({ color, focused }) => <TabIcon icon={Warehouse} color={color as string} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="sales"
        options={{
          title: t('nav.sales'),
          tabBarIcon: ({ color, focused }) => <TabIcon icon={Receipt} color={color as string} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t('nav.more'),
          tabBarIcon: ({ color, focused }) => <TabIcon icon={Menu} color={color as string} focused={focused} />,
        }}
      />
    </Tabs>
  )
}
