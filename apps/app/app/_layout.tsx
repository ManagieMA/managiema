import 'react-native-gesture-handler'
import '../global.css'

import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { useColorScheme } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { applyAppearance, useAppearance, useDarkMode } from '../src/state/appearance'

export default function RootLayout() {
  const system = useColorScheme() === 'dark' ? 'dark' : 'light'
  const theme = useAppearance((state) => state.theme)
  const dark = useDarkMode()
  const initialize = useAppearance((state) => state.initialize)

  useEffect(() => {
    void initialize()
  }, [initialize])

  useEffect(() => {
    applyAppearance(theme, system)
  }, [system, theme])

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(app)" />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
