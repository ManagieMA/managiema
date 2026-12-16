import type { ExpoConfig } from 'expo/config'

const config: ExpoConfig = {
  name: 'managie.ma',
  slug: 'managie-ma',
  version: '1.0.0',
  runtimeVersion: { policy: 'appVersion' },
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
    allowBackup: false,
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
  plugins: [
    'expo-router',
    [
      'expo-build-properties',
      {
        android: {
          usesCleartextTraffic: false,
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
        },
        ios: { useFrameworks: 'static' },
      },
    ],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#FFFFFF',
        image: './assets/splash-icon-1024.png',
        imageWidth: 200,
        resizeMode: 'contain',
        dark: {
          backgroundColor: '#0B0F1C',
          image: './assets/splash-icon-1024.png',
        },
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon-96.png',
        color: '#3A3FE4',
        enableRemoteNotifications: true,
        enableBackgroundRemoteNotifications: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: false,
  },
}

export default config
