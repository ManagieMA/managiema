import { Download, Trash2 } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { Text, View } from 'react-native'
import {
  formatDocumentNumber,
  isValidIce,
  normalizeMoroccanPhone,
  parseAmountToCentimes,
} from '@managie/domain'
import { locales, type Locale } from '@managie/i18n'
import {
  Button,
  Card,
  ChoiceGroup,
  PageHeader,
  Screen,
  SectionTitle,
  StatusBadge,
  TextField,
  Toggle,
} from '@managie/ui'
import { downloadTextFile } from '../lib/export'
import { useAppearance, type ThemeMode } from '../state/appearance'
import { useLocale } from '../state/locale'
import { useWorkspace, type BusinessIdentity } from '../state/workspace'

const themeModes: readonly ThemeMode[] = ['light', 'dark', 'auto']

export function SettingsScreen(): ReactNode {
  const { t, locale, setLocale } = useLocale()
  const { theme, setTheme } = useAppearance()
  const {
    data,
    isDemo,
    updateBusiness,
    updateIdentity,
    updateTaxRate,
    deleteLocalData,
    exportJson,
    exportCatalogueCsv,
  } = useWorkspace()
  const [identity, setIdentity] = useState<BusinessIdentity>(data.business.identity)
  const [rateDrafts, setRateDrafts] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(
      data.business.taxRates.map((rate) => [rate.id, String(rate.rateBasisPoints / 100)]),
    ),
  )
  const [prefix, setPrefix] = useState(data.business.invoicePrefix)
  const [error, setError] = useState<string | undefined>(undefined)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [confirmDelete, setConfirmDelete] = useState(false)

  function updateIdentityField<K extends keyof BusinessIdentity>(
    key: K,
    value: BusinessIdentity[K],
  ): void {
    setIdentity((current) => ({ ...current, [key]: value }))
  }

  function saveIdentity(): void {
    if (identity.name.trim().length === 0) {
      setError(t('common.required'))
      return
    }
    if (identity.ice.trim().length > 0 && !isValidIce(identity.ice)) {
      setError(`${t('settings.ice')}: ${t('common.invalidValue')}`)
      return
    }
    if (identity.phone.trim().length > 0 && !normalizeMoroccanPhone(identity.phone).ok) {
      setError(`${t('settings.phone')}: ${t('common.invalidValue')}`)
      return
    }
    const parsedPhone =
      identity.phone.trim().length === 0 ? undefined : normalizeMoroccanPhone(identity.phone)
    const normalized: BusinessIdentity = {
      ...identity,
      name: identity.name.trim(),
      ice: identity.ice.trim(),
      phone: parsedPhone !== undefined && parsedPhone.ok ? parsedPhone.value : '',
    }
    setIdentity(normalized)
    updateBusiness({ name: normalized.name })
    updateIdentity(normalized)
    setError(undefined)
    setNotice(t('common.saved'))
  }

  function saveRates(): void {
    let invalid = false
    for (const rate of data.business.taxRates) {
      const text = rateDrafts[rate.id] ?? ''
      const parsed = parseAmountToCentimes(text)
      if (!parsed.ok) {
        invalid = true
        break
      }
      updateTaxRate(rate.id, parsed.value)
    }
    if (invalid) {
      setError(t('common.invalidValue'))
      return
    }
    setError(undefined)
    setNotice(t('common.saved'))
  }

  function saveNumbering(): void {
    const test = formatDocumentNumber(prefix.trim().toUpperCase(), 2026, 1)
    if (!test.ok) {
      setError(`${t('settings.invoicePrefix')}: ${t('common.invalidValue')}`)
      return
    }
    updateBusiness({ invoicePrefix: prefix.trim().toUpperCase() })
    setError(undefined)
    setNotice(t('common.saved'))
  }

  const identityFields: readonly {
    readonly key: Exclude<keyof BusinessIdentity, 'subjectToTva'>
    readonly label: string
    readonly keyboardType?: 'default' | 'numeric' | 'phone-pad' | 'email-address'
    readonly placeholder?: string
  }[] = [
    { key: 'name', label: t('settings.companyName') },
    { key: 'legalForm', label: t('settings.legalForm') },
    { key: 'capital', label: t('settings.capital') },
    { key: 'address', label: t('settings.address') },
    { key: 'city', label: t('settings.city') },
    { key: 'ice', label: t('settings.ice'), keyboardType: 'numeric' },
    { key: 'ifNumber', label: t('settings.ifNumber') },
    { key: 'rc', label: t('settings.rc') },
    { key: 'rcTribunal', label: t('settings.rcTribunal') },
    { key: 'patente', label: t('settings.patente') },
    { key: 'cnss', label: t('settings.cnss') },
    { key: 'rib', label: t('settings.rib') },
    {
      key: 'phone',
      label: t('settings.phone'),
      keyboardType: 'phone-pad',
      placeholder: '+212 5 22 00 00 00',
    },
    { key: 'email', label: t('settings.email'), keyboardType: 'email-address' },
  ]

  const prefixPreview = formatDocumentNumber(prefix.trim().toUpperCase(), 2026, 1)

  return (
    <Screen>
      <PageHeader title={t('settings.title')} />
      {notice === undefined ? null : (
        <Text className="rounded-control bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          {notice}
        </Text>
      )}
      {error === undefined ? null : (
        <Text className="rounded-control bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-100">
          {error}
        </Text>
      )}

      <Card>
        <SectionTitle title={t('settings.language')} hint={t('settings.descriptions.language')} />
        <ChoiceGroup
          value={locale}
          options={locales}
          onChange={(value) => setLocale(value as Locale)}
          labelFor={(code) => (code === 'fr' ? 'Français' : code === 'ar' ? 'العربية' : 'English')}
        />
      </Card>

      <Card>
        <SectionTitle
          title={t('settings.appearance')}
          hint={t('settings.descriptions.appearance')}
        />
        <ChoiceGroup
          value={theme}
          options={themeModes}
          onChange={setTheme}
          labelFor={(mode) =>
            mode === 'light'
              ? t('settings.light')
              : mode === 'dark'
                ? t('settings.dark')
                : t('settings.system')
          }
        />
      </Card>

      <Card>
        <SectionTitle title={t('settings.legal')} hint={t('settings.descriptions.company')} />
        <View className="gap-3">
          {identityFields.map((field) => (
            <TextField
              key={field.key}
              label={field.label}
              value={identity[field.key]}
              onChangeText={(value) => updateIdentityField(field.key, value)}
              {...(field.keyboardType === undefined ? {} : { keyboardType: field.keyboardType })}
              {...(field.placeholder === undefined ? {} : { placeholder: field.placeholder })}
              {...(field.key === 'email' || field.key === 'ice' || field.key === 'ifNumber'
                ? { autoCapitalize: 'none' as const }
                : {})}
            />
          ))}
          <Toggle
            label={t('settings.subjectToTva')}
            hint={t('settings.subjectToTvaHint')}
            value={identity.subjectToTva}
            onChange={(value) => updateIdentityField('subjectToTva', value)}
          />
          <Button label={t('common.save')} onPress={saveIdentity} fullWidth />
        </View>
      </Card>

      <Card>
        <SectionTitle title={t('settings.tva')} hint={t('settings.descriptions.sales')} />
        <ChoiceGroup
          label={t('settings.defaultTaxMode')}
          value={data.business.defaultTaxMode === 'ht' ? 'ht' : 'ttc'}
          options={['ttc', 'ht']}
          onChange={(value) => updateBusiness({ defaultTaxMode: value })}
          labelFor={(value) => t(value === 'ttc' ? 'settings.taxModeTtc' : 'settings.taxModeHt')}
        />
        <View className="mt-4 gap-3">
          {data.business.taxRates.map((rate) => (
            <View key={rate.id} className="flex-row items-end gap-3">
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-semibold text-ink dark:text-white">{rate.label}</Text>
                <Text className="text-xs text-textMuted dark:text-textOnDark2">
                  {t('settings.effectiveFrom')}: {rate.effectiveFrom.split('-').reverse().join('/')}
                </Text>
              </View>
              <TextField
                label={t('settings.rate')}
                value={rateDrafts[rate.id] ?? ''}
                onChangeText={(value) =>
                  setRateDrafts((current) => ({ ...current, [rate.id]: value }))
                }
                keyboardType="decimal-pad"
              />
            </View>
          ))}
        </View>
        <View className="mt-4">
          <Button label={t('common.save')} variant="secondary" onPress={saveRates} fullWidth />
        </View>
      </Card>

      <Card>
        <SectionTitle title={t('settings.sales')} hint={t('settings.descriptions.sales')} />
        <View className="gap-3">
          <TextField
            label={t('settings.invoicePrefix')}
            value={prefix}
            onChangeText={setPrefix}
            autoCapitalize="none"
            hint={prefixPreview.ok ? prefixPreview.value : t('common.invalidValue')}
          />
          <Button label={t('common.save')} variant="secondary" onPress={saveNumbering} fullWidth />
        </View>
      </Card>

      <Card>
        <SectionTitle title={t('settings.stock')} hint={t('settings.descriptions.stock')} />
        <Toggle
          label={t('settings.allowNegativeStock')}
          hint={t('settings.allowNegativeStockHint')}
          value={data.business.allowNegativeStock}
          onChange={(value) => updateBusiness({ allowNegativeStock: value })}
        />
      </Card>

      <Card>
        <SectionTitle title={t('settings.dataPrivacy')} />
        <Text className="mb-2 text-sm text-text2 dark:text-textOnDark2">
          {isDemo ? t('settings.storageDemo') : t('settings.storageLocal')}
        </Text>
        <Text className="mb-3 text-sm text-text2 dark:text-textOnDark2">
          {t('settings.syncNotConfigured')}
        </Text>
        {data.outbox.length > 0 ? (
          <View className="mb-3 gap-1 rounded-control bg-mist p-3 dark:bg-surfaceDark-2">
            <Text className="text-xs font-semibold text-ink dark:text-white">
              {t('settings.pendingCommands')}: {data.outbox.length}
            </Text>
            {data.outbox
              .slice(-3)
              .reverse()
              .map((command) => (
                <View key={command.id} className="flex-row items-center justify-between gap-2">
                  <Text className="flex-1 text-xs text-text2 dark:text-textOnDark2">
                    {command.summary}
                  </Text>
                  <StatusBadge label={t('status.queued')} tone="info" />
                </View>
              ))}
          </View>
        ) : null}
        <View className="gap-2">
          <Button
            label={t('settings.exportData')}
            variant="secondary"
            icon={<Download size={16} color="#0E1330" />}
            onPress={() => {
              void downloadTextFile(
                'sauvegarde-managie.json',
                exportJson(),
                'application/json;charset=utf-8',
              )
              setNotice(t('settings.exported'))
            }}
            fullWidth
          />
          <Button
            label={t('settings.exportCsv')}
            variant="secondary"
            icon={<Download size={16} color="#0E1330" />}
            onPress={() => {
              void downloadTextFile(
                'catalogue-managie.csv',
                exportCatalogueCsv(),
                'text/csv;charset=utf-8',
              )
              setNotice(t('settings.exported'))
            }}
            fullWidth
          />
        </View>
        <View className="mt-4 border-t border-line pt-3 dark:border-lineDark">
          {isDemo ? (
            <Text className="text-sm text-text2 dark:text-textOnDark2">
              {t('settings.demoNoDelete')}
            </Text>
          ) : confirmDelete ? (
            <View className="gap-2">
              <Text className="text-sm text-red-700 dark:text-red-300">
                {t('settings.deleteHint')}
              </Text>
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button
                    label={t('common.cancel')}
                    variant="secondary"
                    onPress={() => setConfirmDelete(false)}
                    fullWidth
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label={t('settings.deleteConfirm')}
                    variant="danger"
                    onPress={() => {
                      void deleteLocalData()
                    }}
                    fullWidth
                  />
                </View>
              </View>
            </View>
          ) : (
            <Button
              label={t('settings.deleteAccount')}
              variant="secondary"
              icon={<Trash2 size={16} color="#B91C1C" />}
              onPress={() => setConfirmDelete(true)}
              fullWidth
            />
          )}
        </View>
      </Card>

      <Card>
        <SectionTitle title={t('more.account')} />
        <Text className="text-xs text-textMuted dark:text-textOnDark2">{t('more.version')}</Text>
      </Card>
    </Screen>
  )
}
