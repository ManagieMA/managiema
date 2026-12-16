import { Link, router, usePathname } from 'expo-router'
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  Check,
  ChevronDown,
  FileText,
  Globe,
  Home,
  Info,
  Languages,
  LayoutGrid,
  Monitor,
  Moon,
  MoreHorizontal,
  Package,
  Receipt,
  Search,
  Settings,
  ShoppingCart,
  Store,
  Sun,
  Tags,
  Truck,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react-native'
import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { formatMessage, localeInfo, locales, type TranslationKey } from '@managie/i18n'
import { Avatar, IconButton, StatusBadge } from '@managie/ui'
import { useThemeColors } from '../lib/theme'
import { useAppearance, useDarkMode, type ThemeMode } from '../state/appearance'
import { useLocale } from '../state/locale'
import { lowStockProducts, useWorkspace } from '../state/workspace'
import logoDark from '../../assets/logo-dark.png'
import logoLight from '../../assets/logo-light.png'

interface NavEntry {
  readonly label: TranslationKey
  readonly href: string
  readonly icon: ReactNode
}

const iconSize = 18

function buildNavGroups(iconColor: string): readonly {
  readonly label: TranslationKey
  readonly items: readonly NavEntry[]
}[] {
  return [
    {
      label: 'shell.groupGeneral',
      items: [
        { label: 'nav.overview', href: '/home', icon: <Home size={iconSize} color={iconColor} /> },
        {
          label: 'nav.pos',
          href: '/pos',
          icon: <ShoppingCart size={iconSize} color={iconColor} />,
        },
        {
          label: 'nav.reports',
          href: '/reports',
          icon: <BarChart3 size={iconSize} color={iconColor} />,
        },
      ],
    },
    {
      label: 'shell.groupCatalog',
      items: [
        {
          label: 'nav.products',
          href: '/stock/products',
          icon: <Package size={iconSize} color={iconColor} />,
        },
        {
          label: 'nav.categories',
          href: '/stock/categories',
          icon: <Tags size={iconSize} color={iconColor} />,
        },
        {
          label: 'nav.suppliers',
          href: '/stock/suppliers',
          icon: <Truck size={iconSize} color={iconColor} />,
        },
      ],
    },
    {
      label: 'shell.groupStock',
      items: [
        {
          label: 'nav.inventory',
          href: '/stock',
          icon: <Boxes size={iconSize} color={iconColor} />,
        },
        {
          label: 'nav.movements',
          href: '/stock/movements',
          icon: <ArrowLeftRight size={iconSize} color={iconColor} />,
        },
        {
          label: 'nav.alerts',
          href: '/stock/alerts',
          icon: <AlertTriangle size={iconSize} color={iconColor} />,
        },
      ],
    },
    {
      label: 'shell.groupSales',
      items: [
        { label: 'nav.sales', href: '/sales', icon: <Receipt size={iconSize} color={iconColor} /> },
        {
          label: 'nav.customers',
          href: '/sales/customers',
          icon: <Users size={iconSize} color={iconColor} />,
        },
        {
          label: 'nav.invoices',
          href: '/sales/invoices',
          icon: <FileText size={iconSize} color={iconColor} />,
        },
      ],
    },
  ]
}

const themeOrder: readonly ThemeMode[] = ['light', 'dark', 'auto']

function Logo({
  dark,
  compact = false,
}: {
  readonly dark: boolean
  readonly compact?: boolean
}): ReactNode {
  return (
    <Image
      source={dark ? logoDark : logoLight}
      style={{ width: compact ? 124 : 154, height: compact ? 28 : 35 }}
      resizeMode="contain"
      accessibilityLabel="managie.ma"
    />
  )
}

function Sidebar({ pathname }: { readonly pathname: string }): ReactNode {
  const { t } = useLocale()
  const { data } = useWorkspace()
  const alerts = lowStockProducts(data).length
  const dark = useDarkMode()
  const colors = useThemeColors()
  const iconColor = colors.icon
  return (
    <View className="h-full w-64 shrink-0 border-r border-line bg-white px-3 py-5 dark:border-lineDark dark:bg-surfaceDark-1 dark:shadow-none">
      <View className="mb-6 px-3">
        <Logo dark={dark} />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {buildNavGroups(iconColor).map((group) => (
          <View key={group.label} className="mb-5">
            <Text className="mb-2 px-3 text-[11px] font-bold uppercase tracking-[1.2px] text-textMuted dark:text-textOnDark2">
              {t(group.label)}
            </Text>
            {group.items.map((item) => {
              const active =
                pathname === item.href ||
                (item.href !== '/home' && pathname.startsWith(`${item.href}/`))
              return (
                <Link key={item.href} href={item.href} asChild>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    className={`mb-1 min-h-11 flex-row items-center justify-between rounded-control px-3 py-2.5 ${active ? 'bg-blue-50 dark:bg-blue-500/12' : 'active:bg-mist dark:active:bg-surfaceDark-2'}`}
                  >
                    <View className="flex-row items-center gap-2.5">
                      {item.icon}
                      <Text
                        className={`text-sm ${active ? 'font-bold text-blue-700 dark:text-linkOnDark' : 'text-text2 dark:text-textOnDark2'}`}
                      >
                        {t(item.label)}
                      </Text>
                    </View>
                    {item.label === 'nav.alerts' && alerts > 0 ? (
                      <View className="min-w-5 items-center rounded-pill bg-red-600 px-1.5 py-0.5">
                        <Text className="text-[10px] font-bold text-white">{alerts}</Text>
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

function MenuPanel({
  title,
  children,
  onClose,
}: {
  readonly title: string
  readonly children: ReactNode
  readonly onClose: () => void
}): ReactNode {
  return (
    <>
      <Pressable accessibilityLabel="close" onPress={onClose} className="absolute inset-0 z-40" />
      <View className="absolute right-4 top-16 z-50 w-64 rounded-card border border-line bg-white p-2 shadow-tinted dark:border-lineDark dark:bg-surfaceDark-1 dark:shadow-none">
        <Text className="px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-textMuted dark:text-textOnDark2">
          {title}
        </Text>
        {children}
      </View>
    </>
  )
}

function MenuItem({
  label,
  onPress,
  selected = false,
  icon,
}: {
  readonly label: string
  readonly onPress: () => void
  readonly selected?: boolean
  readonly icon?: ReactNode
}): ReactNode {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className="min-h-11 flex-row items-center justify-between gap-2 rounded-control px-3 py-2 active:bg-blue-50 dark:active:bg-surfaceDark-3"
    >
      <View className="flex-row items-center gap-2">
        {icon}
        <Text className="text-sm text-ink dark:text-textOnDark">{label}</Text>
      </View>
      {selected ? <Check size={16} color="#8E93FF" /> : null}
    </Pressable>
  )
}

function CommandPalette({
  visible,
  onClose,
}: {
  readonly visible: boolean
  readonly onClose: () => void
}): ReactNode {
  const { t, locale } = useLocale()
  const { data } = useWorkspace()
  const dark = useDarkMode()
  const colors = useThemeColors()
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!visible) setQuery('')
  }, [visible])

  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    if (term.length === 0) return []
    const products = data.products
      .filter(
        (product) =>
          product.nameFr.toLocaleLowerCase().includes(term) ||
          product.nameAr.includes(term) ||
          product.sku.toLocaleLowerCase().includes(term) ||
          product.barcodes.some((barcode) => barcode.includes(term)),
      )
      .slice(0, 5)
      .map((product) => ({
        key: `p-${product.id}`,
        label: product.nameFr,
        hint: product.sku,
        href: `/stock/products?q=${encodeURIComponent(product.nameFr)}`,
      }))
    const customers = data.customers
      .filter((customer) => customer.name.toLocaleLowerCase().includes(term))
      .slice(0, 4)
      .map((customer) => ({
        key: `c-${customer.id}`,
        label: customer.name,
        hint: customer.city,
        href: `/sales/customers?q=${encodeURIComponent(customer.name)}`,
      }))
    const sales = data.sales
      .filter((sale) => sale.ref.toLocaleLowerCase().includes(term))
      .slice(0, 4)
      .map((sale) => ({
        key: `s-${sale.id}`,
        label: sale.ref,
        hint: sale.customerId,
        href: `/sales?q=${encodeURIComponent(sale.ref)}`,
      }))
    const invoices = data.invoices
      .filter((invoice) => invoice.number.toLocaleLowerCase().includes(term))
      .slice(0, 4)
      .map((invoice) => ({
        key: `i-${invoice.id}`,
        label: invoice.number,
        hint: invoice.customerId,
        href: `/sales/invoices?q=${encodeURIComponent(invoice.number)}`,
      }))
    return [...products, ...customers, ...sales, ...invoices]
  }, [data, query])

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center bg-ink/50 px-4 pt-20">
        <Pressable className="absolute inset-0" onPress={onClose} accessibilityLabel="close" />
        <View className="w-full max-w-xl rounded-card border border-line bg-white p-4 shadow-tinted dark:border-lineDark dark:bg-surfaceDark-1 dark:shadow-none">
          <View className="flex-row items-center gap-2">
            <Search size={18} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              autoFocus
              placeholder={t('shell.search')}
              placeholderTextColor={dark ? '#8A94B0' : '#6B7090'}
              accessibilityLabel={t('shell.search')}
              className="min-h-11 flex-1 bg-transparent text-base text-ink dark:text-textOnDark"
            />
            <IconButton
              label={t('common.close')}
              icon={<X size={18} color={colors.icon} />}
              onPress={onClose}
            />
          </View>
          <ScrollView className="mt-3 max-h-80" keyboardShouldPersistTaps="handled">
            {query.trim().length > 0 && results.length === 0 ? (
              <Text className="px-2 py-4 text-sm text-text2 dark:text-textOnDark2">
                {t('shell.noResults')}
              </Text>
            ) : null}
            {results.map((result) => (
              <Pressable
                key={result.key}
                accessibilityRole="button"
                onPress={() => {
                  onClose()
                  router.push(result.href)
                }}
                className="min-h-12 flex-row items-center justify-between rounded-control px-3 py-2 active:bg-blue-50 dark:active:bg-surfaceDark-3"
              >
                <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                  {result.label}
                </Text>
                <Text className="text-xs text-textMuted dark:text-textOnDark2">{result.hint}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text className="mt-2 text-xs text-textMuted dark:text-textOnDark2">
            {localeInfo[locale].label} · {t('shell.commandHint')}
          </Text>
        </View>
      </View>
    </Modal>
  )
}

export function AppShell({ children }: { readonly children: ReactNode }): ReactNode {
  const pathname = usePathname()
  const { width } = useWindowDimensions()
  const wide = Platform.OS === 'web' && width >= 1024
  const compact = Platform.OS === 'web' && width < 640
  const { locale, setLocale, t } = useLocale()
  const { theme, setTheme } = useAppearance()
  const { data, isDemo } = useWorkspace()
  const dark = useDarkMode()
  const colors = useThemeColors()
  const iconColor = colors.icon
  const [menu, setMenu] = useState<'language' | 'theme' | 'notifications' | 'account' | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const alerts = lowStockProducts(data)

  useEffect(() => {
    setMenu(null)
    setPaletteOpen(false)
  }, [pathname])

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
      }
      if (event.key === 'Escape') setPaletteOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const businessName = data.business.name.length > 0 ? data.business.name : t('shell.business')
  const initials = businessName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')

  const themeLabel = (mode: ThemeMode): string =>
    mode === 'light' ? t('shell.light') : mode === 'dark' ? t('shell.dark') : t('shell.system')

  return (
    <SafeAreaView
      className="min-h-[100dvh] flex-1 bg-mist dark:bg-surfaceDark-0"
      edges={['top', 'left', 'right']}
    >
      <View className="min-h-[100dvh] flex-1 flex-row">
        {wide ? <Sidebar pathname={pathname} /> : null}
        <View className="min-w-0 flex-1">
          <View className="relative z-30 border-b border-line bg-white px-4 py-2.5 dark:border-lineDark dark:bg-surfaceDark-1 dark:shadow-none">
            <View className="flex-row items-center justify-between gap-3">
              <View className="flex-row items-center gap-3">
                {wide || compact ? null : <Logo dark={dark} compact />}
                {wide ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('shell.search')}
                    onPress={() => setPaletteOpen(true)}
                    className="min-h-11 w-full max-w-md flex-row items-center gap-2 rounded-control border border-line bg-mist px-3 dark:border-lineDark dark:bg-surfaceDark-2"
                  >
                    <Search size={16} color={colors.muted} />
                    <Text className="flex-1 text-sm text-textMuted dark:text-textOnDark2">
                      {t('shell.search')}
                    </Text>
                    <Text className="rounded-sm border border-line px-1.5 py-0.5 text-[10px] font-semibold text-textMuted dark:border-lineDark dark:text-textOnDark2">
                      {t('shell.commandHint')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <View className="flex-row items-center gap-1.5">
                {wide || compact ? null : (
                  <IconButton
                    label={t('shell.searchShort')}
                    icon={<Search size={18} color={iconColor} />}
                    onPress={() => setPaletteOpen(true)}
                  />
                )}
                {compact ? null : (
                  <IconButton
                    label={t('shell.notifications')}
                    badge={alerts.length}
                    active={menu === 'notifications'}
                    icon={<Bell size={18} color={iconColor} />}
                    onPress={() => setMenu(menu === 'notifications' ? null : 'notifications')}
                  />
                )}
                <IconButton
                  label={t('shell.language')}
                  active={menu === 'language'}
                  icon={<Languages size={18} color={iconColor} />}
                  onPress={() => setMenu(menu === 'language' ? null : 'language')}
                />
                <IconButton
                  label={t('shell.theme')}
                  active={menu === 'theme'}
                  icon={
                    dark ? (
                      <Moon size={18} color={iconColor} />
                    ) : (
                      <Sun size={18} color={iconColor} />
                    )
                  }
                  onPress={() => setMenu(menu === 'theme' ? null : 'theme')}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('nav.settings')}
                  accessibilityState={{ selected: pathname === '/settings' }}
                  onPress={() => router.push('/settings')}
                  className={`h-11 w-11 items-center justify-center rounded-pill border ${
                    pathname === '/settings'
                      ? 'border-blue-500 bg-blue-500'
                      : 'border-blue-100 bg-blue-50 active:bg-blue-100 dark:border-lineDark dark:bg-surfaceDark-3 dark:active:bg-surfaceDark-2'
                  }`}
                >
                  <Settings size={18} color={pathname === '/settings' ? '#FFFFFF' : colors.brand} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('shell.account')}
                  onPress={() => setMenu(menu === 'account' ? null : 'account')}
                  className="h-11 w-11 items-center justify-center rounded-pill"
                >
                  <Avatar initials={initials.length > 0 ? initials : 'M'} />
                </Pressable>
              </View>
            </View>

            {menu === 'language' ? (
              <MenuPanel title={t('shell.language')} onClose={() => setMenu(null)}>
                {locales.map((item) => (
                  <MenuItem
                    key={item}
                    label={localeInfo[item].label}
                    selected={item === locale}
                    icon={<Globe size={16} color={iconColor} />}
                    onPress={() => {
                      setLocale(item)
                      setMenu(null)
                    }}
                  />
                ))}
              </MenuPanel>
            ) : null}
            {menu === 'theme' ? (
              <MenuPanel title={t('shell.theme')} onClose={() => setMenu(null)}>
                {themeOrder.map((mode) => (
                  <MenuItem
                    key={mode}
                    label={themeLabel(mode)}
                    selected={mode === theme}
                    icon={
                      mode === 'light' ? (
                        <Sun size={16} color={iconColor} />
                      ) : mode === 'dark' ? (
                        <Moon size={16} color={iconColor} />
                      ) : (
                        <Monitor size={16} color={iconColor} />
                      )
                    }
                    onPress={() => {
                      setTheme(mode)
                      setMenu(null)
                    }}
                  />
                ))}
              </MenuPanel>
            ) : null}
            {menu === 'notifications' ? (
              <MenuPanel title={t('shell.notifications')} onClose={() => setMenu(null)}>
                {alerts.length === 0 ? (
                  <Text className="px-3 py-3 text-sm text-text2 dark:text-textOnDark2">
                    {t('home.noAlerts')}
                  </Text>
                ) : (
                  alerts.slice(0, 4).map((product) => (
                    <MenuItem
                      key={product.id}
                      label={product.nameFr}
                      icon={<AlertTriangle size={16} color={colors.warning} />}
                      onPress={() => {
                        setMenu(null)
                        router.push('/stock/alerts')
                      }}
                    />
                  ))
                )}
                <MenuItem
                  label={formatMessage(locale, 'home.viewAllAlerts', { count: alerts.length })}
                  icon={<MoreHorizontal size={16} color={iconColor} />}
                  onPress={() => {
                    setMenu(null)
                    router.push('/stock/alerts')
                  }}
                />
              </MenuPanel>
            ) : null}
            {menu === 'account' ? (
              <MenuPanel title={t('shell.account')} onClose={() => setMenu(null)}>
                <View className="px-3 py-2">
                  <Text className="text-sm font-semibold text-ink dark:text-textOnDark">
                    {businessName}
                  </Text>
                  <Text className="mt-0.5 text-xs text-text2 dark:text-textOnDark2">
                    {isDemo ? t('shell.demoMode') : t('settings.storageLocal')}
                  </Text>
                </View>
                <MenuItem
                  label={t('nav.settings')}
                  icon={<Settings size={16} color={iconColor} />}
                  onPress={() => {
                    setMenu(null)
                    router.push('/settings')
                  }}
                />
                <MenuItem
                  label={t('nav.reports')}
                  icon={<BarChart3 size={16} color={iconColor} />}
                  onPress={() => {
                    setMenu(null)
                    router.push('/reports')
                  }}
                />
                <MenuItem
                  label={t('nav.pos')}
                  icon={<Wallet size={16} color={iconColor} />}
                  onPress={() => {
                    setMenu(null)
                    router.push('/pos')
                  }}
                />
              </MenuPanel>
            ) : null}
          </View>

          {isDemo ? (
            <View className="flex-row items-center gap-2 border-b border-blue-100 bg-blue-50 px-4 py-2 dark:border-lineDark dark:bg-surfaceDark-2">
              <Info size={15} color={colors.brand} />
              <Text className="text-xs font-semibold text-blue-700 dark:text-linkOnDark">
                {t('shell.demoBanner')}
              </Text>
            </View>
          ) : null}

          <View className="min-h-0 flex-1">{children}</View>
        </View>
      </View>
      <CommandPalette visible={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </SafeAreaView>
  )
}

export function ScreenHeader({
  title,
  subtitle,
  action,
}: {
  readonly title: string
  readonly subtitle?: string
  readonly action?: ReactNode
}): ReactNode {
  return (
    <View className="mb-1 flex-row items-start justify-between gap-3">
      <View className="min-w-0 flex-1">
        <Text className="text-2xl font-bold text-ink dark:text-textOnDark">{title}</Text>
        {subtitle === undefined ? null : (
          <Text className="mt-1 text-sm text-text2 dark:text-textOnDark2">{subtitle}</Text>
        )}
      </View>
      {action}
    </View>
  )
}

export function QuickLink({
  href,
  label,
  icon,
}: {
  readonly href: string
  readonly label: string
  readonly icon: ReactNode
}): ReactNode {
  return (
    <Link href={href} asChild>
      <Pressable className="min-h-12 flex-row items-center gap-2 rounded-control border border-line bg-white px-3 py-2 active:bg-blue-50 dark:border-lineDark dark:bg-surfaceDark-1 dark:active:bg-surfaceDark-2">
        {icon}
        <Text className="text-sm font-semibold text-ink dark:text-textOnDark">{label}</Text>
      </Pressable>
    </Link>
  )
}

export const shellIcons = {
  Store,
  LayoutGrid,
  User,
  ChevronDown,
  StatusBadge,
}
