# Decisions

| # | Decision | Reason | Date |
|---|----------|--------|------|
| 1 | Sub-agents run sequentially as lead (only the web researcher sub-agent exists in this environment). | Coding sub-agents are unavailable; the master prompt allows sequential roles. | 2026-12-18 |
| 2 | Report `from`/`to` accept RFC 3339 or date-only `YYYY-MM-DD`; date-only maps to 00:00 Casablanca via `managie_domain::time::start_of_casablanca_date`; both bounds are inclusive start-of-day, so `to` is exclusive. | Chromium here reports Africa/Casablanca offset as 0 (wrong), and millisecond bounds caused a refetch loop. Server-side calendar mapping is deterministic. | 2026-12-18 |
| 3 | POS sends date-only bounds computed from `todayIsoDate()` (Casablanca calendar date) on web and mobile. | Keeps client simple and avoids trusting device timezone offset. | 2026-12-18 |
| 4 | Logo upload validates PNG/JPEG magic bytes, base64 input capped at 1 MiB, requires `Permission::SettingsManage`; GET returns 204 when no logo exists. | Avoids 404 noise in Settings and rejects non-image payloads. | 2026-12-18 |
| 5 | Mobile app is native-only (`platforms: ['ios','android']`); web scripts, `react-native-web` and `@expo/metro-runtime` removed. | Master prompt requires native-only mobile. Web app covers browser use. | 2026-12-18 |
| 6 | Camera scan uses `expo-camera` (`CameraView` + `useCameraPermissions`), matches exact barcode or SKU, runs on device only; scan lock prevents duplicate reads for 1.2 s after a miss. | In-scope POS requirement with least new surface. | 2026-12-18 |
| 7 | Favourites are stored per business in AsyncStorage (`managie.mobile.favorites.<businessId>`). | Works offline, namespaced per tenant, cleaned with business switch. | 2026-12-18 |
| 8 | iOS/TestFlight and signed Android builds are documented as CI/EAS jobs, not run here. | No macOS, Apple account, Android SDK or Expo token on this machine. | 2026-12-18 |
| 9 | No force-push; tag only on green `main` after checks. | Safety rules. | 2026-12-18 |
