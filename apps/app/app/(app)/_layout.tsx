import { Slot } from 'expo-router'
import { useEffect } from 'react'
import { AppShell } from '../../src/components/AppShell'
import { useAppearance } from '../../src/state/appearance'
import { useLocale } from '../../src/state/locale'
import { useWorkspace } from '../../src/state/workspace'

export default function AppLayout() {
  const initializeWorkspace = useWorkspace((state) => state.initialize)
  const initializeLocale = useLocale((state) => state.initialize)
  const initializeAppearance = useAppearance((state) => state.initialize)

  useEffect(() => {
    void initializeWorkspace()
    void initializeLocale()
    void initializeAppearance()
  }, [initializeAppearance, initializeLocale, initializeWorkspace])

  return (
    <AppShell>
      <Slot />
    </AppShell>
  )
}
