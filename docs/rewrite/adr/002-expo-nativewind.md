# ADR 002 — Expo SDK 57 + stable NativeWind 4

- Status: Accepted (deviation from "current Expo SDK")
- Context: Official Expo docs list SDK 58 (RN 0.88, React 19.3) as current, but NativeWind's stable release is v4.2.7, documented for Expo SDK 57 with Tailwind CSS 3; NativeWind v5 is still RC and its tested target is Expo 57/RN 0.86.
- Decision: Use Expo SDK 57.0.x + React Native 0.86 + React 19.2.3 + NativeWind 4.2.7 + Tailwind CSS 3.4.x, all exact-pinned via `pnpm expo install --fix` verification.
- Consequences: Stable, documented compatibility; not on newest Expo SDK. Revisit when NativeWind v5 is stable and officially supports a newer SDK.
