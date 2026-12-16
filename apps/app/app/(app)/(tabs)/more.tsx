import { Link } from 'expo-router'
import {
  BarChart3,
  Boxes,
  ChevronRight,
  FileText,
  Package,
  Settings,
  Tags,
  Truck,
  Users,
  Wallet,
} from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Card, PageHeader, Screen, SectionTitle } from '@managie/ui'
import type { TranslationKey } from '@managie/i18n'
import { useThemeColors } from '../../../src/lib/theme'
import { useLocale } from '../../../src/state/locale'
import { useWorkspace } from '../../../src/state/workspace'

interface MoreEntry {
  readonly labelKey: TranslationKey
  readonly href: string
  readonly icon: ReactNode
}

function buildGroups(iconColor: string): readonly {
  readonly titleKey: TranslationKey
  readonly entries: readonly MoreEntry[]
}[] {
  return [
    {
      titleKey: 'more.general',
      entries: [
        {
          labelKey: 'nav.reports',
          href: '/reports',
          icon: <BarChart3 size={18} color={iconColor} />,
        },
        {
          labelKey: 'nav.settings',
          href: '/settings',
          icon: <Settings size={18} color={iconColor} />,
        },
      ],
    },
    {
      titleKey: 'more.catalog',
      entries: [
        {
          labelKey: 'nav.products',
          href: '/stock/products',
          icon: <Package size={18} color={iconColor} />,
        },
        {
          labelKey: 'nav.categories',
          href: '/stock/categories',
          icon: <Tags size={18} color={iconColor} />,
        },
        {
          labelKey: 'nav.suppliers',
          href: '/stock/suppliers',
          icon: <Truck size={18} color={iconColor} />,
        },
      ],
    },
    {
      titleKey: 'more.stock',
      entries: [
        { labelKey: 'nav.inventory', href: '/stock', icon: <Boxes size={18} color={iconColor} /> },
        {
          labelKey: 'nav.movements',
          href: '/stock/movements',
          icon: <Boxes size={18} color={iconColor} />,
        },
      ],
    },
    {
      titleKey: 'more.sales',
      entries: [
        { labelKey: 'nav.pos', href: '/pos', icon: <Wallet size={18} color={iconColor} /> },
        { labelKey: 'nav.sales', href: '/sales', icon: <FileText size={18} color={iconColor} /> },
        {
          labelKey: 'nav.customers',
          href: '/sales/customers',
          icon: <Users size={18} color={iconColor} />,
        },
        {
          labelKey: 'nav.invoices',
          href: '/sales/invoices',
          icon: <FileText size={18} color={iconColor} />,
        },
      ],
    },
  ]
}

export default function MoreScreen(): ReactNode {
  const { t } = useLocale()
  const colors = useThemeColors()
  const { isDemo } = useWorkspace()
  return (
    <Screen>
      <PageHeader title={t('more.title')} overline={t('more.overline')} />
      {buildGroups(colors.brand).map((group) => (
        <Card key={group.titleKey}>
          <SectionTitle title={t(group.titleKey)} />
          <View className="gap-1">
            {group.entries.map((entry) => (
              <Link key={entry.href} href={entry.href} asChild>
                <Pressable className="min-h-12 flex-row items-center gap-3 rounded-control px-2 py-2 active:bg-blue-50 dark:active:bg-surfaceDark-2">
                  <View className="h-9 w-9 items-center justify-center rounded-tile bg-blue-50 dark:bg-surfaceDark-2">
                    {entry.icon}
                  </View>
                  <Text className="flex-1 text-sm font-semibold text-ink dark:text-textOnDark">
                    {t(entry.labelKey)}
                  </Text>
                  <ChevronRight size={18} color={colors.muted} />
                </Pressable>
              </Link>
            ))}
          </View>
        </Card>
      ))}
      <Text className="text-center text-xs text-textMuted dark:text-textOnDark2">
        {isDemo ? t('settings.storageDemo') : t('more.version')}
      </Text>
    </Screen>
  )
}
