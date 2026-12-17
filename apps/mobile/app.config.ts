import type { ExpoConfig } from 'expo/config'

const config: ExpoConfig = {
  name: 'managie.ma',
  slug: 'managie-ma',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  scheme: 'managie',
  platforms: ['ios', 'android', 'web'],
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'ma.managie.app',
  },
  android: {
    package: 'ma.managie.app',
    softwareKeyboardLayoutMode: 'resize',
    predictiveBackGestureEnabled: true,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-foreground-1024.png',
      backgroundImage: './assets/adaptive-background-1024.png',
      monochromeImage: './assets/adaptive-monochrome-1024.png',
    },
  },
  web: {
    bundler: 'metro',
    favicon: './assets/favicon.png',
  },
  icon: './assets/icon-ios-1024.png',
  plugins: ['expo-router', 'expo-status-bar'],
  experiments: {
    typedRoutes: false,
  },
}

export default config
