import { Redirect } from 'expo-router'

/** Legacy public entry point; kept so existing links and marketing CTAs work. */
export default function LegacyAppEntry() {
  return <Redirect href="/home" />
}
