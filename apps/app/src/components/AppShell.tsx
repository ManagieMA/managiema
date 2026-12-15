import { Link, router, usePathname } from 'expo-router'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Badge } from '@managie/ui'
import { locales, localeInfo, type Locale } from '@managie/i18n'
import { useAppearance, type ThemeMode } from '../state/appearance'
import { useLocale } from '../state/locale'
import { useWorkspace } from '../state/workspace'

interface NavEntry {
  readonly label:
    | 'nav.overview'
    | 'nav.reports'
    | 'nav.settings'
    | 'nav.products'
    | 'nav.categories'
    | 'nav.suppliers'
    | 'nav.inventory'
    | 'nav.movements'
    | 'nav.alerts'
    | 'nav.sales'
    | 'nav.customers'
    | 'nav.invoices'
  readonly href: string
}

const navGroups: readonly {
  readonly label:
    'shell.groupGeneral' | 'shell.groupCatalog' | 'shell.groupStock' | 'shell.groupSales'
  readonly items: readonly NavEntry[]
}[] = [
  {
    label: 'shell.groupGeneral',
    items: [
      { label: 'nav.overview', href: '/home' },
      { label: 'nav.reports', href: '/reports' },
      { label: 'nav.settings', href: '/settings' },
    ],
  },
  {
    label: 'shell.groupCatalog',
    items: [
      { label: 'nav.products', href: '/stock/products' },
      { label: 'nav.categories', href: '/stock/categories' },
      { label: 'nav.suppliers', href: '/stock/suppliers' },
    ],
  },
  {
    label: 'shell.groupStock',
    items: [
      { label: 'nav.inventory', href: '/stock' },
      { label: 'nav.movements', href: '/stock/movements' },
      { label: 'nav.alerts', href: '/stock/alerts' },
    ],
  },
  {
    label: 'shell.groupSales',
    items: [
      { label: 'nav.sales', href: '/sales' },
      { label: 'nav.customers', href: '/sales/customers' },
      { label: 'nav.invoices', href: '/sales/invoices' },
    ],
  },
]

const themeOrder: readonly ThemeMode[] = ['light', 'dark', 'auto']

export function ScreenHeader({
  title,
  subtitle,
  action,
}: {
  readonly title: string
  readonly subtitle?: string
  readonly action?: ReactNode
}): ReactNode {
  const { t } = useLocale()
  return (
    <View className="mb-1 flex-row items-start justify-between gap-3">
      <View className="flex-1">
        <View className="flex-row items-center gap-2">
          <Text className="text-2xl font-bold text-ink dark:text-white">{title}</Text>
          <Badge label={t('common.sampleData')} tone="brand" />
        </View>
        {subtitle === undefined ? null : (
          <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">{subtitle}</Text>
        )}
      </View>
      {action}
    </View>
  )
}

function Sidebar(): ReactNode {
  const pathname = usePathname()
  const { t } = useLocale()
  const { workspace } = useWorkspace()
  const alertCount = workspace.products.filter((product) => product.stock < product.min).length
  return (
    <View className="w-60 shrink-0 border-r border-line bg-white px-3 py-5 dark:border-lineDark dark:bg-surfaceDark-1">
      <View className="mb-6 px-3">
        <Text className="text-xl font-extrabold text-blue-600 dark:text-linkOnDark">
          managie.ma
        </Text>
        <Text className="mt-1 text-xs text-textMuted dark:text-textOnDark2">
          {t('app.tagline')}
        </Text>
      </View>
      <ScrollView>
        {navGroups.map((group) => (
          <View key={group.label} className="mb-5">
            <Text className="mb-2 px-3 text-xs font-bold uppercase tracking-wide text-textMuted">
              {t(group.label)}
            </Text>
            {group.items.map((item) => {
              const active =
                pathname === item.href ||
                (item.href !== '/home' && pathname.startsWith(`${item.href}/`))
              return (
                <Link key={item.href} href={item.href} asChild>
                  <Pressable
                    className={`mb-1 flex-row items-center justify-between rounded-control px-3 py-2.5 ${active ? 'bg-blue-100 dark:bg-surfaceDark-2' : ''}`}
                  >
                    <Text
                      className={`text-sm ${active ? 'font-bold text-blue-700 dark:text-linkOnDark' : 'text-text2 dark:text-textOnDark2'}`}
                    >
                      {t(item.label)}
                    </Text>
                    {item.label === 'nav.alerts' && alertCount > 0 ? (
                      <View className="rounded-pill bg-red-600 px-2 py-0.5">
                        <Text className="text-xs font-bold text-white">{alertCount}</Text>
                      </View>
                    ) : null}
                  </Pressable>
                </Link>
              )
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  )
}

function GlobalSearch(): ReactNode {
  const [query, setQuery] = useState('')
  const { workspace } = useWorkspace()
  const { t } = useLocale()
  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    if (term.length < 2) return []
    const products = workspace.products
      .filter((product) => product.name.toLocaleLowerCase().includes(term))
      .slice(0, 3)
      .map((product) => ({ label: product.name, href: '/stock/products' }))
    const sales = workspace.sales
      .filter(
        (sale) =>
          sale.ref.toLocaleLowerCase().includes(term) ||
          sale.client.toLocaleLowerCase().includes(term),
      )
      .slice(0, 3)
      .map((sale) => ({ label: `${sale.ref} · ${sale.client}`, href: '/sales' }))
    return [...products, ...sales]
  }, [query, workspace])

  return (
    <View className="relative w-full max-w-sm">
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t('shell.search')}
        accessibilityLabel={t('shell.search')}
        className="h-10 rounded-control border border-line bg-mist px-3 text-sm text-ink dark:border-lineDark dark:bg-surfaceDark-2 dark:text-white"
      />
      {results.length > 0 ? (
        <View className="absolute left-0 right-0 top-11 z-10 rounded-control border border-line bg-white p-2 shadow-tinted dark:border-lineDark dark:bg-surfaceDark-1">
          {results.map((result) => (
            <Pressable
              key={result.label}
              onPress={() => {
                router.push(result.href)
                setQuery('')
              }}
              className="rounded-sm px-2 py-2 active:bg-blue-50"
            >
              <Text className="text-sm text-ink dark:text-white">{result.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  )
}

function QuickControls(): ReactNode {
  const { locale, setLocale, t } = useLocale()
  const { theme, setTheme } = useAppearance()
  const nextLocale: Locale = locales[(locales.indexOf(locale) + 1) % locales.length] ?? 'fr'
  const nextTheme = themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length] ?? 'light'
  return (
    <View className="flex-row items-center gap-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('shell.language')}
        onPress={() => setLocale(nextLocale)}
        className="rounded-pill bg-blue-50 px-3 py-2 dark:bg-surfaceDark-2"
      >
        <Text className="text-xs font-bold text-blue-700 dark:text-linkOnDark">
          {localeInfo[locale].label}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('shell.theme')}
        onPress={() => setTheme(nextTheme)}
        className="rounded-pill bg-mist px-3 py-2 dark:bg-surfaceDark-2"
      >
        <Text className="text-xs font-bold text-ink dark:text-white">
          {nextTheme === 'auto'
            ? t('settings.auto')
            : nextTheme === 'dark'
              ? t('settings.dark')
              : t('settings.light')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('shell.notifications')}
        onPress={() => router.push('/stock/alerts')}
        className="rounded-pill bg-mist px-3 py-2 dark:bg-surfaceDark-2"
      >
        <Text className="text-xs font-bold text-ink dark:text-white">
          {t('shell.notifications')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('shell.account')}
        onPress={() => router.push('/settings')}
        className="rounded-pill bg-ink px-3 py-2"
      >
        <Text className="text-xs font-bold text-white">{t('shell.account')}</Text>
      </Pressable>
    </View>
  )
}

export function AppShell({ children }: { readonly children: ReactNode }): ReactNode {
  const { width } = useWindowDimensions()
  const wide = Platform.OS === 'web' && width >= 1024
  return (
    <SafeAreaView className="flex-1 bg-mist dark:bg-ink">
      <View className="flex-1 flex-row">
        {wide ? <Sidebar /> : null}
        <View className="flex-1">
          <View className="border-b border-line bg-white px-4 py-3 dark:border-lineDark dark:bg-surfaceDark-1">
            <View className="flex-row items-center justify-between gap-3">
              <GlobalSearch />
              <QuickControls />
            </View>
          </View>
          <View className="flex-1 px-4 py-5">{children}</View>
        </View>
      </View>
    </SafeAreaView>
  )
}
