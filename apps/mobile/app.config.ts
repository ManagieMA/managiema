import type { ExpoConfig } from 'expo/config'

const config: ExpoConfig = {
  name: 'managie.ma',
  slug: 'managie-ma',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  scheme: 'managie',
  platforms: ['ios', 'android'],
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'ma.managie.app',
    infoPlist: {
      NSCameraUsageDescription: "managie.ma utilise la caméra pour scanner les codes-barres des produits.",
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: 'ma.managie.app',
    softwareKeyboardLayoutMode: 'resize',
    predictiveBackGestureEnabled: true,
    permissions: ['CAMERA'],
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-foreground-1024.png',
      backgroundImage: './assets/adaptive-background-1024.png',
      monochromeImage: './assets/adaptive-monochrome-1024.png',
    },
  },
  icon: './assets/icon-ios-1024.png',
  plugins: [
    'expo-router',
    'expo-status-bar',
    [
      'expo-camera',
      {
        cameraPermission: "managie.ma utilise la caméra pour scanner les codes-barres des produits.",
      },
    ],
  ],
  experiments: {
    typedRoutes: false,
  },
}

export default config
