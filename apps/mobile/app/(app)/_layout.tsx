import { useState } from 'react'
import { Platform, View } from 'react-native'
import { Redirect, Stack } from 'expo-router'
import { Store } from 'lucide-react-native'
import { unwrap } from '@managie/api-client'
import { Button, Card, InlineAlert, Page, SelectField, TextField } from '@/components/ui'
import { Splash } from '@/components/Splash'
import { api } from '@/lib/api'
import { businessTypeLabel, errorMessage } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useSession } from '@/state/session'
import { useAppTheme } from '@/state/theme'

const TYPES = ['epicerie', 'superette', 'boutique', 'quincaillerie', 'grossiste', 'distributeur'] as const

function FirstBusinessGate() {
  const { t } = useI18n()
  const { reload, logout } = useSession()
  const { colors } = useAppTheme()
  const [name, setName] = useState('')
  const [type, setType] = useState('epicerie')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const create = async () => {
    setError(null)
    if (!name.trim()) {
      setError(t('onboarding.errorName'))
      return
    }
    setBusy(true)
    try {
      unwrap(await api.POST('/v1/businesses', { body: { name: name.trim(), business_type: type } }))
      await reload()
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page title={t('onboarding.step1Title')} subtitle={t('onboarding.step1Desc')} overline={t('onboarding.overline')}>
      <Card>
        <View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: colors.infoBg, alignItems: 'center', justifyContent: 'center' }}>
          <Store size={24} color={colors.primary} />
        </View>
        {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
        <TextField label={t('onboarding.businessName')} value={name} onChangeText={setName} required />
        <SelectField label={t('onboarding.businessType')} value={type} options={TYPES.map((item) => ({ value: item, label: businessTypeLabel(t, item) }))} onChange={setType} />
        <Button label={t('onboarding.createBusiness')} onPress={() => void create()} loading={busy} size="lg" fullWidth />
        <Button label={t('shell.signOut')} variant="ghost" onPress={() => void logout()} />
      </Card>
    </Page>
  )
}

export default function AppLayout() {
  const { status, business } = useSession()
  const { colors } = useAppTheme()
  if (status === 'loading') return <Splash />
  if (status === 'signedOut') return <Redirect href="/login" />
  if (!business) return <FirstBusinessGate />
  const native = Platform.OS !== 'web'
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: native ? 'slide_from_right' : 'none',
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
        animationDuration: 260,
      }}
    />
  )
}
