import { Slot } from 'expo-router'
import { useEffect } from 'react'
import { AppShell } from '../../src/components/AppShell'
import { OnboardingLoading, OnboardingScreen } from '../../src/screens/OnboardingScreen'
import { useAppearance } from '../../src/state/appearance'
import { useLocale } from '../../src/state/locale'
import { useWorkspace } from '../../src/state/workspace'

export default function AppLayout() {
  const mode = useWorkspace((state) => state.mode)
  const initializeWorkspace = useWorkspace((state) => state.initialize)
  const initializeLocale = useLocale((state) => state.initialize)
  const initializeAppearance = useAppearance((state) => state.initialize)

  useEffect(() => {
    void initializeWorkspace()
    void initializeLocale()
    void initializeAppearance()
  }, [initializeAppearance, initializeLocale, initializeWorkspace])

  if (mode === 'loading') return <OnboardingLoading />
  if (mode === 'onboarding') return <OnboardingScreen />

  return (
    <AppShell>
      <Slot />
    </AppShell>
  )
}
