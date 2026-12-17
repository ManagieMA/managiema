import { useState } from 'react'
import { Redirect, useRouter } from 'expo-router'
import { Image, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button, Card, Chips, InlineAlert, TextField, Txt } from '@/components/ui'
import { Splash } from '@/components/Splash'
import { errorMessage } from '@/lib/format'
import { supportedLocales, useI18n } from '@/state/i18n'
import { useSession } from '@/state/session'
import { useAppTheme } from '@/state/theme'

export default function LoginScreen() {
  const { t, locale, setLocale, localeLabel } = useI18n()
  const { status, login, demoLogin } = useSession()
  const { colors, spacing, resolved } = useAppTheme()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)

  if (status === 'loading') return <Splash />
  if (status === 'signedIn') return <Redirect href="/home" />

  const submit = async () => {
    setError(null)
    if (!email.trim() || !password) {
      setError(t('auth.required'))
      return
    }
    setBusy(true)
    try {
      await login(email.trim(), password)
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  const demo = async () => {
    setError(null)
    setDemoBusy(true)
    try {
      await demoLogin()
    } catch (err) {
      setError(errorMessage(t, err))
    } finally {
      setDemoBusy(false)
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
            gap: spacing[5],
            maxWidth: 520,
            width: '100%',
            alignSelf: 'center',
          }}
        >
          <View style={{ alignItems: 'center', gap: spacing[3] }}>
            <Image
              source={resolved === 'dark' ? require('../assets/managie-horizontal-dark.png') : require('../assets/managie-horizontal-light.png')}
              style={{ width: 208, height: 36 }}
              resizeMode="contain"
              accessibilityLabel="managie.ma"
            />
            <Txt variant="tiny" numberOfLines={2} style={{ maxWidth: 300, textAlign: 'center' }}>
              {t('app.tagline')}
            </Txt>
            <Chips
              options={supportedLocales.map((value) => ({ value, label: value.toUpperCase() }))}
              value={locale}
              onChange={(value) => setLocale(value as typeof locale)}
            />
          </View>

          <Card style={{ padding: spacing[5], gap: spacing[4] }}>
            <View style={{ gap: 6 }}>
              <Txt variant="overline">{t('app.name')}</Txt>
              <Txt variant="title">{t('auth.signInTitle')}</Txt>
              <Txt variant="small">{t('auth.signInSubtitle')}</Txt>
            </View>
            {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
            <TextField
              label={t('auth.email')}
              value={email}
              onChangeText={setEmail}
              placeholder="vous@exemple.ma"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              required
              editable={!busy && !demoBusy}
            />
            <TextField
              label={t('auth.password')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
              textContentType="password"
              required
              editable={!busy && !demoBusy}
              onSubmitEditing={() => void submit()}
              returnKeyType="done"
            />
            <Button label={t('auth.submit')} onPress={() => void submit()} loading={busy} disabled={demoBusy} size="lg" fullWidth />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
              <Txt variant="tiny">{t('auth.or')}</Txt>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
            </View>
            <Button label={t('auth.demo')} variant="secondary" onPress={() => void demo()} loading={demoBusy} disabled={busy} size="lg" fullWidth />
            <Txt variant="tiny" center>
              {t('auth.demoHint')}
            </Txt>
          </Card>

          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Txt variant="small">{t('auth.noAccount')}</Txt>
            <Button label={t('auth.createAccount')} variant="ghost" size="sm" onPress={() => router.push('/register')} />
          </View>
          <Txt variant="tiny" center>
            {localeLabel} · {t('auth.brandHeadline')}
          </Txt>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
