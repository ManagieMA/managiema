import { router, useFocusEffect, useIsFocused } from 'expo-router'
import {
  Boxes,
  Check,
  Download,
  FileText,
  Languages,
  Monitor,
  Receipt,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react-native'
import type { ReactNode } from 'react'
import { useCallback, useEffect, useState } from 'react'
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native'
import {
  formatDocumentNumber,
  isValidIce,
  normalizeMoroccanPhone,
  parseAmountToCentimes,
} from '@managie/domain'
import { localeInfo, locales, type TranslationKey } from '@managie/i18n'
import { ChoiceGroup, SectionTitle, StatusBadge, TextField, Toggle } from '@managie/ui'
import { downloadTextFile } from '../lib/export'
import { useAppearance, type ThemeMode } from '../state/appearance'
import { useLocale } from '../state/locale'
import { useWorkspace, type BusinessIdentity } from '../state/workspace'
import markDark from '../../assets/mark-dark.png'

const themeModes: readonly ThemeMode[] = ['light', 'dark', 'auto']

type SettingsSection =
  'language' | 'appearance' | 'legal' | 'taxes' | 'sales' | 'stock' | 'privacy' | 'account'

interface Category {
  readonly id: SettingsSection
  readonly label: string
  readonly icon: (color: string) => ReactNode
}

const popupColors = {
  brand: '#A5A9FF',
  muted: '#9AA3BB',
  danger: '#FB7185',
} as const

function PanelCard({
  children,
  className = '',
}: {
  readonly children: ReactNode
  readonly className?: string
}): ReactNode {
  return (
    <View className={`rounded-card border border-lineDark bg-surfaceDark-1 p-5 ${className}`}>
      {children}
    </View>
  )
}

function PopupButton({
  label,
  onPress,
  variant = 'primary',
  icon,
  fullWidth = false,
  disabled = false,
}: {
  readonly label: string
  readonly onPress: () => void
  readonly variant?: 'primary' | 'secondary' | 'danger'
  readonly icon?: (color: string) => ReactNode
  readonly fullWidth?: boolean
  readonly disabled?: boolean
}): ReactNode {
  const tone =
    variant === 'primary'
      ? 'border border-blue-400 bg-blue-500'
      : variant === 'danger'
        ? 'border border-red-800 bg-red-950'
        : 'border border-lineDark bg-surfaceDark-2'
  const textTone = variant === 'danger' ? 'text-red-200' : 'text-white'
  const iconColor = variant === 'danger' ? popupColors.danger : '#FFFFFF'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-11 flex-row items-center justify-center gap-2 rounded-control px-4 py-2.5 ${tone} ${fullWidth ? 'w-full' : ''} ${disabled ? 'opacity-50' : 'active:opacity-80'}`}
    >
      {icon === undefined ? null : icon(iconColor)}
      <Text className={`text-sm font-semibold ${textTone}`}>{label}</Text>
    </Pressable>
  )
}

function CategoryButton({
  label,
  icon,
  active,
  onPress,
  compact = false,
}: {
  readonly label: string
  readonly icon: (color: string) => ReactNode
  readonly active: boolean
  readonly onPress: () => void
  readonly compact?: boolean
}): ReactNode {
  const color = active ? popupColors.brand : popupColors.muted
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      className={
        compact
          ? `min-h-9 flex-row items-center gap-2 rounded-pill border px-3 ${active ? 'border-blue-500 bg-blue-500/20' : 'border-lineDark bg-surfaceDark-2'}`
          : `mb-1 min-h-11 flex-row items-center gap-3 rounded-control px-3 py-2.5 ${active ? 'bg-surfaceDark-3' : 'active:bg-surfaceDark-2'}`
      }
    >
      {icon(color)}
      <Text
        className={`${compact ? 'text-xs' : 'flex-1 text-sm'} ${active ? 'font-bold text-white' : 'text-textOnDark2'}`}
      >
        {label}
      </Text>
      {active && !compact ? <Check size={14} color={popupColors.brand} /> : null}
    </Pressable>
  )
}

function CategoryGroup({
  label,
  children,
}: {
  readonly label: string
  readonly children: ReactNode
}): ReactNode {
  return (
    <View className="mb-5">
      <Text className="mb-2 px-3 text-[11px] font-bold uppercase tracking-[1.2px] text-textOnDark2">
        {label}
      </Text>
      {children}
    </View>
  )
}

export function SettingsScreen(): ReactNode {
  const { t, locale, setLocale } = useLocale()
  const { theme, setTheme } = useAppearance()
  const { width } = useWindowDimensions()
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
  const [section, setSection] = useState<SettingsSection>('language')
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
  const [dismissed, setDismissed] = useState(false)
  const focused = useIsFocused()
  const visible = focused && !dismissed

  useFocusEffect(
    useCallback(() => {
      setDismissed(false)
    }, []),
  )

  const rtl = localeInfo[locale].dir === 'rtl'
  const wide = width >= 768
  const rowStyle: ViewStyle = { flexDirection: 'row' }

  const close = useCallback(() => {
    setDismissed(true)
    router.replace('/home')
  }, [router])

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [close, visible])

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

  const categoryGroups: readonly {
    readonly label: TranslationKey
    readonly items: readonly Category[]
  }[] = [
    {
      label: 'settings.groupPreferences',
      items: [
        {
          id: 'language',
          label: t('settings.language'),
          icon: (color) => <Languages size={18} color={color} />,
        },
        {
          id: 'appearance',
          label: t('settings.appearance'),
          icon: (color) => <Monitor size={18} color={color} />,
        },
      ],
    },
    {
      label: 'settings.groupBusiness',
      items: [
        {
          id: 'legal',
          label: t('settings.legal'),
          icon: (color) => <Store size={18} color={color} />,
        },
        {
          id: 'taxes',
          label: t('settings.tva'),
          icon: (color) => <Receipt size={18} color={color} />,
        },
        {
          id: 'sales',
          label: t('settings.sales'),
          icon: (color) => <Receipt size={18} color={color} />,
        },
        {
          id: 'stock',
          label: t('settings.stock'),
          icon: (color) => <Boxes size={18} color={color} />,
        },
      ],
    },
    {
      label: 'settings.groupSystem',
      items: [
        {
          id: 'privacy',
          label: t('settings.dataPrivacy'),
          icon: (color) => <FileText size={18} color={color} />,
        },
        {
          id: 'account',
          label: t('more.account'),
          icon: (color) => <User size={18} color={color} />,
        },
      ],
    },
  ]

  const allCategories = categoryGroups.flatMap((group) => group.items)
  const activeLabel =
    allCategories.find((item) => item.id === section)?.label ?? t('settings.title')

  function renderSection(): ReactNode {
    if (section === 'language') {
      return (
        <PanelCard>
          <SectionTitle title={t('settings.language')} hint={t('settings.descriptions.language')} />
          <ChoiceGroup
            value={locale}
            options={locales}
            onChange={setLocale}
            labelFor={(code) =>
              code === 'fr' ? 'Français' : code === 'ar' ? 'العربية' : 'English'
            }
          />
        </PanelCard>
      )
    } else if (section === 'appearance') {
      return (
        <PanelCard>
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
        </PanelCard>
      )
    } else if (section === 'legal') {
      return (
        <PanelCard>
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
            <View className="pt-1">
              <PopupButton label={t('common.save')} onPress={saveIdentity} fullWidth />
            </View>
          </View>
        </PanelCard>
      )
    } else if (section === 'taxes') {
      return (
        <PanelCard>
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
              <View key={rate.id} className="items-end gap-3" style={rowStyle}>
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-semibold text-white">{rate.label}</Text>
                  <Text className="text-xs text-textOnDark2">
                    {t('settings.effectiveFrom')}:{' '}
                    {rate.effectiveFrom.split('-').reverse().join('/')}
                  </Text>
                </View>
                <View className="w-24">
                  <TextField
                    label={t('settings.rate')}
                    value={rateDrafts[rate.id] ?? ''}
                    onChangeText={(value) =>
                      setRateDrafts((current) => ({ ...current, [rate.id]: value }))
                    }
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>
            ))}
          </View>
          <View className="mt-4">
            <PopupButton
              label={t('common.save')}
              variant="secondary"
              onPress={saveRates}
              fullWidth
            />
          </View>
        </PanelCard>
      )
    } else if (section === 'sales') {
      return (
        <PanelCard>
          <SectionTitle title={t('settings.sales')} hint={t('settings.descriptions.sales')} />
          <View className="gap-3">
            <TextField
              label={t('settings.invoicePrefix')}
              value={prefix}
              onChangeText={setPrefix}
              autoCapitalize="none"
              hint={prefixPreview.ok ? prefixPreview.value : t('common.invalidValue')}
            />
            <PopupButton
              label={t('common.save')}
              variant="secondary"
              onPress={saveNumbering}
              fullWidth
            />
          </View>
        </PanelCard>
      )
    } else if (section === 'stock') {
      return (
        <PanelCard>
          <SectionTitle title={t('settings.stock')} hint={t('settings.descriptions.stock')} />
          <Toggle
            label={t('settings.allowNegativeStock')}
            hint={t('settings.allowNegativeStockHint')}
            value={data.business.allowNegativeStock}
            onChange={(value) => updateBusiness({ allowNegativeStock: value })}
          />
        </PanelCard>
      )
    } else if (section === 'privacy') {
      return (
        <PanelCard>
          <SectionTitle title={t('settings.dataPrivacy')} />
          <Text className="mb-2 text-sm text-textOnDark2">
            {isDemo ? t('settings.storageDemo') : t('settings.storageLocal')}
          </Text>
          <Text className="mb-3 text-sm text-textOnDark2">{t('settings.syncNotConfigured')}</Text>
          {data.outbox.length > 0 ? (
            <View className="mb-3 gap-1 rounded-control border border-lineDark bg-surfaceDark-2 p-3">
              <Text className="text-xs font-semibold text-white">
                {t('settings.pendingCommands')}: {data.outbox.length}
              </Text>
              {data.outbox
                .slice(-3)
                .reverse()
                .map((command) => (
                  <View key={command.id} className="flex-row items-center justify-between gap-2">
                    <Text className="flex-1 text-xs text-textOnDark2">{command.summary}</Text>
                    <StatusBadge label={t('status.queued')} tone="info" />
                  </View>
                ))}
            </View>
          ) : null}
          <View className="gap-2">
            <PopupButton
              label={t('settings.exportData')}
              variant="secondary"
              icon={(color) => <Download size={16} color={color} />}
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
            <PopupButton
              label={t('settings.exportCsv')}
              variant="secondary"
              icon={(color) => <Download size={16} color={color} />}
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
          <View className="mt-4 border-t border-lineDark pt-3">
            {isDemo ? (
              <Text className="text-sm text-textOnDark2">{t('settings.demoNoDelete')}</Text>
            ) : confirmDelete ? (
              <View className="gap-2">
                <Text className="text-sm text-red-300">{t('settings.deleteHint')}</Text>
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <PopupButton
                      label={t('common.cancel')}
                      variant="secondary"
                      onPress={() => setConfirmDelete(false)}
                      fullWidth
                    />
                  </View>
                  <View className="flex-1">
                    <PopupButton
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
              <PopupButton
                label={t('settings.deleteAccount')}
                variant="secondary"
                icon={(color) => <Trash2 size={16} color={color} />}
                onPress={() => setConfirmDelete(true)}
                fullWidth
              />
            )}
          </View>
        </PanelCard>
      )
    } else {
      return (
        <PanelCard>
          <SectionTitle title={t('more.account')} />
          <Text className="text-xs text-textOnDark2">{t('more.version')}</Text>
        </PanelCard>
      )
    }
  }

  const sectionContent = renderSection()

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={close}
    >
      <View className="flex-1 items-center justify-center bg-ink/80 p-0 md:p-6">
        <Pressable
          className="absolute inset-0"
          accessibilityRole="button"
          accessibilityLabel={t('settings.close')}
          onPress={close}
        />
        <View
          className="dark relative z-10 mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden border border-lineDark bg-surfaceDark-0 md:h-auto md:max-h-[92%] md:rounded-card"
          style={{
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 24 },
            shadowOpacity: 0.45,
            shadowRadius: 48,
            elevation: 24,
          }}
        >
          <View className="h-1 w-full bg-blue-500" />
          <View
            className="relative border-b border-lineDark px-5 py-4"
            style={{ paddingRight: 68 }}
          >
            <View className="min-w-0 flex-row items-center gap-3" style={rowStyle}>
              <View className="h-11 w-11 shrink-0 items-center justify-center rounded-control border border-blue-400 bg-blue-500">
                <Image
                  source={markDark}
                  style={{ width: 28, height: 26 }}
                  resizeMode="contain"
                  accessibilityLabel="managie.ma"
                />
              </View>
              <View className="min-w-0">
                <Text className="text-lg font-bold text-white">{t('settings.title')}</Text>
                <Text className="text-xs text-textOnDark2">{t('settings.subtitle')}</Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('settings.close')}
              onPress={close}
              className="absolute right-5 top-4 h-10 w-10 items-center justify-center rounded-pill border border-lineDark bg-surfaceDark-2 active:bg-surfaceDark-3"
            >
              <X size={18} color={popupColors.muted} />
            </Pressable>
          </View>

          <View className="flex min-h-0 flex-1" style={rowStyle}>
            {wide ? (
              <View
                className="w-[260px] shrink-0 border-r border-lineDark bg-surfaceDark-1 p-4"
                style={rtl ? { borderLeftWidth: 1, borderRightWidth: 0 } : undefined}
              >
                {categoryGroups.map((group) => (
                  <CategoryGroup key={group.label} label={t(group.label)}>
                    {group.items.map((item) => (
                      <CategoryButton
                        key={item.id}
                        label={item.label}
                        icon={item.icon}
                        active={section === item.id}
                        onPress={() => setSection(item.id)}
                      />
                    ))}
                  </CategoryGroup>
                ))}
              </View>
            ) : null}

            <View className="flex min-w-0 flex-1 flex-col">
              {wide ? null : (
                <View className="border-b border-lineDark bg-surfaceDark-1">
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{
                      flexDirection: 'row',
                      gap: 8,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                    }}
                  >
                    {allCategories.map((item) => (
                      <CategoryButton
                        key={item.id}
                        label={item.label}
                        icon={item.icon}
                        active={section === item.id}
                        onPress={() => setSection(item.id)}
                        compact
                      />
                    ))}
                  </ScrollView>
                </View>
              )}

              <ScrollView
                className="min-w-0 flex-1 bg-surfaceDark-0"
                contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
                keyboardShouldPersistTaps="handled"
              >
                <Text className="mb-4 text-[11px] font-bold uppercase tracking-[1.5px] text-textOnDark2">
                  {activeLabel}
                </Text>
                {notice === undefined ? null : (
                  <Text className="mb-3 rounded-control border border-emerald-800 bg-emerald-950 px-3 py-2 text-sm text-emerald-100">
                    {notice}
                  </Text>
                )}
                {error === undefined ? null : (
                  <Text className="mb-3 rounded-control border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-100">
                    {error}
                  </Text>
                )}
                {sectionContent}
              </ScrollView>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  )
}
