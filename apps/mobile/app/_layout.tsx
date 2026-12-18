import 'react-native-gesture-handler'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Platform, StyleSheet, View } from 'react-native'
import { isApiError } from '@managie/api-client'
import { SHELL_MAX_WIDTH, ToastProvider } from '@/components/ui'
import { I18nProvider, useI18n } from '@/state/i18n'
import { OutboxProvider } from '@/state/outbox'
import { SessionProvider } from '@/state/session'
import { ThemeProvider, useAppTheme } from '@/state/theme'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (isApiError(error) && error.status >= 400 && error.status < 500) return false
        return failureCount < 1
      },
      staleTime: 15_000,
      refetchOnWindowFocus: false,
    },
  },
})

function RootNavigator() {
  const { resolved, colors } = useAppTheme()
  const { isRtl } = useI18n()
  const native = Platform.OS !== 'web'
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.bg,
        ...(native
          ? null
          : {
              backgroundColor: resolved === 'dark' ? '#050608' : '#E7E9F3',
              alignItems: 'center',
            }),
      }}
    >
      <View
        style={[
          {
            flex: 1,
            width: '100%',
            maxWidth: native ? undefined : SHELL_MAX_WIDTH,
            backgroundColor: colors.bg,
            direction: isRtl ? 'rtl' : 'ltr',
            overflow: 'hidden',
          },
          native
            ? null
            : {
                borderLeftWidth: StyleSheet.hairlineWidth,
                borderRightWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
                shadowColor: '#000',
                shadowOpacity: resolved === 'dark' ? 0.55 : 0.14,
                shadowRadius: 30,
                shadowOffset: { width: 0, height: 0 },
              },
        ]}
      >
        <StatusBar style={resolved === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: native ? 'slide_from_right' : 'none',
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
            animationDuration: 260,
          }}
        >
          <Stack.Screen name="index" options={{ animation: native ? 'fade' : 'none' }} />
          <Stack.Screen name="login" options={{ animation: native ? 'fade' : 'none' }} />
          <Stack.Screen name="register" options={{ animation: native ? 'slide_from_bottom' : 'none' }} />
          <Stack.Screen name="(app)" options={{ animation: native ? 'fade' : 'none' }} />
        </Stack>
      </View>
    </View>
  )
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <I18nProvider>
              <ToastProvider>
                <SessionProvider>
                  <OutboxProvider>
                    <RootNavigator />
                  </OutboxProvider>
                </SessionProvider>
              </ToastProvider>
            </I18nProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
