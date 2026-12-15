import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { Badge, Button, Card, Screen, SectionTitle } from '@managie/ui'
import type { TranslationKey } from '@managie/i18n'
import { ScreenHeader } from '../components/AppShell'
import { themeModes, useAppearance, type ThemeMode } from '../state/appearance'
import { useLocale } from '../state/locale'
import type { Locale } from '@managie/i18n'
import { useWorkspace } from '../state/workspace'

function Field({
  label,
  value,
  onChange,
}: {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
}): ReactNode {
  return (
    <View className="mb-3">
      <Text className="mb-1 text-sm font-semibold text-ink dark:text-white">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        className="h-11 rounded-control border border-line bg-mist px-3 text-sm text-ink dark:border-lineDark dark:bg-surfaceDark-2 dark:text-white"
      />
    </View>
  )
}

function Toggle({
  label,
  value,
  onChange,
}: {
  readonly label: string
  readonly value: boolean
  readonly onChange: (value: boolean) => void
}): ReactNode {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      onPress={() => onChange(!value)}
      className="mb-2 flex-row items-center justify-between rounded-control bg-mist px-3 py-3 dark:bg-surfaceDark-2"
    >
      <Text className="flex-1 text-sm text-ink dark:text-white">{label}</Text>
      <View
        className={`h-6 w-11 justify-center rounded-pill px-1 ${value ? 'bg-blue-500' : 'bg-textMuted'}`}
      >
        <View className={`h-4 w-4 rounded-pill bg-white ${value ? 'self-end' : 'self-start'}`} />
      </View>
    </Pressable>
  )
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  labelFor,
}: {
  readonly label: string
  readonly value: T
  readonly options: readonly T[]
  readonly onChange: (value: T) => void
  readonly labelFor?: (option: T) => string
}): ReactNode {
  return (
    <View className="mb-4">
      <Text className="mb-2 text-sm font-semibold text-ink dark:text-white">{label}</Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityLabel={option}
            onPress={() => onChange(option)}
            className={`rounded-pill px-3 py-2 ${option === value ? 'bg-blue-500' : 'bg-mist dark:bg-surfaceDark-2'}`}
          >
            <Text
              className={`text-xs font-bold ${option === value ? 'text-white' : 'text-ink dark:text-white'}`}
            >
              {labelFor === undefined ? option : labelFor(option)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

const categoryLabels: readonly {
  readonly key: TranslationKey
  readonly description: TranslationKey
}[] = [
  { key: 'settings.appearance', description: 'settings.descriptions.appearance' },
  { key: 'settings.language', description: 'settings.descriptions.language' },
  { key: 'settings.company', description: 'settings.descriptions.company' },
  { key: 'settings.stock', description: 'settings.descriptions.stock' },
  { key: 'settings.sales', description: 'settings.descriptions.sales' },
  { key: 'settings.notifications', description: 'settings.descriptions.notifications' },
  { key: 'settings.team', description: 'settings.descriptions.team' },
]

export function SettingsScreen() {
  const { locale, setLocale, t } = useLocale()
  const { settings, updateSettings, storageMode } = useWorkspace()
  const { theme, setTheme } = useAppearance()

  const themeLabel = (mode: ThemeMode): string =>
    mode === 'light'
      ? t('settings.light')
      : mode === 'dark'
        ? t('settings.dark')
        : t('settings.auto')

  return (
    <Screen>
      <ScreenHeader
        title={t('settings.title')}
        subtitle={t('app.tagline')}
        action={
          <Button
            label={t('notes.title')}
            variant="secondary"
            onPress={() => router.push('/settings/notes')}
          />
        }
      />
      <Badge
        label={storageMode === 'demo' ? t('settings.storageDemo') : t('settings.storageSupabase')}
        tone="brand"
      />

      <ScrollView horizontal>
        <View className="flex-row gap-2">
          {categoryLabels.map((category) => (
            <View
              key={category.key}
              className="w-52 rounded-card border border-line bg-white p-4 dark:border-lineDark dark:bg-surfaceDark-1"
            >
              <Text className="text-base font-bold text-ink dark:text-white">
                {t(category.key)}
              </Text>
              <Text className="mt-1 text-xs text-text2 dark:text-textOnDark2">
                {t(category.description)}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <Card>
        <SectionTitle title={t('settings.appearance')} hint={t('settings.modeHint')} />
        <Choice
          label={t('settings.mode')}
          value={theme}
          options={themeModes}
          onChange={setTheme}
          labelFor={themeLabel}
        />
      </Card>

      <Card>
        <SectionTitle title={t('settings.language')} />
        <Choice
          label={t('settings.interfaceLang')}
          value={locale}
          options={['fr', 'ar', 'en'] as Locale[]}
          onChange={setLocale}
          labelFor={(option) =>
            option === 'fr' ? 'Français' : option === 'ar' ? 'العربية' : 'English'
          }
        />
      </Card>

      <Card>
        <SectionTitle title={t('settings.company')} />
        <Field
          label={t('settings.companyName')}
          value={settings.companyName}
          onChange={(companyName) => updateSettings({ companyName })}
        />
        <Field
          label={t('settings.city')}
          value={settings.city}
          onChange={(city) => updateSettings({ city })}
        />
        <Field
          label={t('settings.ice')}
          value={settings.ice}
          onChange={(ice) => updateSettings({ ice })}
        />
        <Field
          label={t('settings.currency')}
          value={settings.currency}
          onChange={(currency) => updateSettings({ currency })}
        />
      </Card>

      <Card>
        <SectionTitle title={t('settings.stock')} />
        <Field
          label={t('settings.threshold')}
          value={settings.threshold}
          onChange={(threshold) => updateSettings({ threshold })}
        />
        <Field
          label={t('settings.unit')}
          value={settings.unit}
          onChange={(unit) => updateSettings({ unit })}
        />
        <Toggle
          label={t('settings.autoThreshold')}
          value={settings.autoThreshold}
          onChange={(autoThreshold) => updateSettings({ autoThreshold })}
        />
      </Card>

      <Card>
        <SectionTitle title={t('settings.sales')} />
        <Field
          label={t('settings.invoicePrefix')}
          value={settings.invoicePrefix}
          onChange={(invoicePrefix) => updateSettings({ invoicePrefix })}
        />
        <Field
          label={t('settings.tva')}
          value={settings.tva}
          onChange={(tva) => updateSettings({ tva })}
        />
        <Field
          label={t('settings.dueDays')}
          value={settings.dueDays}
          onChange={(dueDays) => updateSettings({ dueDays })}
        />
      </Card>

      <Card>
        <SectionTitle title={t('settings.notifications')} />
        <Toggle
          label={t('settings.lowStock')}
          value={settings.lowStock}
          onChange={(lowStock) => updateSettings({ lowStock })}
        />
        <Toggle
          label={t('settings.dailyReport')}
          value={settings.dailyReport}
          onChange={(dailyReport) => updateSettings({ dailyReport })}
        />
        <Toggle
          label={t('settings.lateInvoice')}
          value={settings.lateInvoice}
          onChange={(lateInvoice) => updateSettings({ lateInvoice })}
        />
        <Field
          label={t('settings.notifEmail')}
          value={settings.notifEmail}
          onChange={(notifEmail) => updateSettings({ notifEmail })}
        />
      </Card>

      <Card>
        <SectionTitle title={t('settings.team')} />
        <Badge label={t('settings.roleOwner')} tone="brand" />
        <Badge label={t('settings.roleStock')} />
        <Badge label={t('settings.roleCashier')} />
      </Card>
    </Screen>
  )
}
