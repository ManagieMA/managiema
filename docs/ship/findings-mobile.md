# Findings — Mobile

## Verified
- `bun run typecheck` in `apps/mobile`: exit 0.
- `bunx expo export --platform android --output-dir dist`: exit 0; Hermes bundle produced: `_expo/static/js/android/entry-*.hbc` (7.4 MB), `metadata.json`. Evidence: `evidence/mobile-export.log`.
- `expo config --type public`: `platforms` no longer includes web; bundle id `ma.managie.app`, package `ma.managie.app`.
- Source grep confirms no `Platform.OS === 'web'` branches remain in mobile app code; `react-native-web` and `@expo/metro-runtime` removed from dependencies and lockfile; web scripts removed; old `dist` web build deleted.

## Native-only changes
- `app.config.ts`: `platforms: ['ios','android']`; `expo-camera` plugin with camera permission text; `NSCameraUsageDescription`; Android `CAMERA` permission; `ITSAppUsesNonExemptEncryption: false`.
- `app/(app)/(tabs)/pos.tsx`: barcode scanner modal (`CameraView`, EAN-13/EAN-8/UPC-A/UPC-E/Code128/Code39/QR) matching exact barcode or SKU, error message and haptic error when unknown, haptic on add and on successful sale, warning haptic on offline queued sale; per-business favourites persisted in AsyncStorage with quick-add chips and star toggle; split tenders, cash change due, hold/resume tickets, share receipt already present.
- Locale keys added in FR/AR/EN: `pos.scan`, `pos.scanHint`, `pos.scanNotFound`, `pos.scanPermission`, `pos.favorites`.

## Not verified
- No APK/AAB, no emulator or device launch, no Maestro flow: this machine has no Android SDK, `adb` or Maestro. Only typecheck and bundling were verified.
- Camera scanning, haptics and favourites were not exercised on a device.
- No iOS build or TestFlight (Linux host, no Apple account). Added macOS CI job `.github/workflows/ci.yml` `mobile-ios` (expo prebuild + pods + unsigned simulator build); not yet executed.
- EAS profiles exist in `apps/mobile/eas.json` (`preview`, `production`); `eas build` requires `EXPO_TOKEN` and store credentials.
- No push notifications, biometric re-lock or offline PDF generation on mobile; these remain roadmap items.
