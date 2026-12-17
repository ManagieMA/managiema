import { useState } from 'react'
import { Redirect, useRouter } from 'expo-router'
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button, Card, InlineAlert, SelectField, TextField, Txt } from '@/components/ui'
import { Splash } from '@/components/Splash'
import { businessTypeLabel, errorMessage } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useSession } from '@/state/session'
import { useAppTheme } from '@/state/theme'

const TYPES = ['epicerie', 'superette', 'boutique', 'quincaillerie', 'grossiste', 'distributeur'] as const

export default function RegisterScreen() {
  const { t } = useI18n()
  const { status, register } = useSession()
  const { colors, spacing } = useAppTheme()
  const router = useRouter()
  const [name, setName] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [businessType, setBusinessType] = useState('epicerie')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (status === 'loading') return <Splash />
  if (status === 'signedIn') return <Redirect href="/home" />

  const submit = async () => {
    setError(null)
    if (!name.trim() || !businessName.trim() || !email.trim()) {
      setError(t('auth.required'))
      return
    }
    if (password.length < 10) {
      setError(t('auth.passwordHint'))
      return
    }
    setBusy(true)
    try {
      await register({
        email: email.trim(),
        password,
        name: name.trim(),
        businessName: businessName.trim(),
        businessType,
      })
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            paddingHorizontal: spacing[5],
            paddingVertical: spacing[8],
            gap: spacing[4],
            maxWidth: 560,
            width: '100%',
            alignSelf: 'center',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
              <Txt size={21} weight="700" color={colors.onPrimary}>
                m.
              </Txt>
            </View>
            <Txt variant="heading">managie.ma</Txt>
          </View>
          <Card style={{ padding: spacing[5], gap: spacing[4] }}>
            <View style={{ gap: 6 }}>
              <Txt variant="overline">{t('onboarding.overline')}</Txt>
              <Txt variant="title">{t('auth.registerTitle')}</Txt>
              <Txt variant="small">{t('auth.registerSubtitle')}</Txt>
            </View>
            {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
            <TextField label={t('auth.name')} value={name} onChangeText={setName} autoComplete="name" required editable={!busy} />
            <TextField label={t('auth.businessName')} value={businessName} onChangeText={setBusinessName} required editable={!busy} />
            <SelectField
              label={t('auth.businessType')}
              value={businessType}
              options={TYPES.map((type) => ({ value: type, label: businessTypeLabel(t, type) }))}
              onChange={setBusinessType}
              required
              disabled={busy}
            />
            <TextField
              label={t('auth.email')}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              required
              editable={!busy}
            />
            <TextField
              label={t('auth.password')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              hint={t('auth.passwordHint')}
              required
              editable={!busy}
              onSubmitEditing={() => void submit()}
              returnKeyType="done"
            />
            <Button label={t('auth.registerSubmit')} onPress={() => void submit()} loading={busy} size="lg" fullWidth />
          </Card>
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            <Txt variant="small">{t('auth.haveAccount')}</Txt>
            <Button label={t('auth.submit')} variant="ghost" size="sm" onPress={() => router.replace('/login')} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
