import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { AlertTriangle, ArrowLeftRight, ArrowRight, BarChart3, FileText, Settings, Users } from 'lucide-react-native'
import { Pressable, View } from 'react-native'
import { unwrap } from '@managie/api-client'
import { Badge, Button, Card, Page, SectionTitle, Txt } from '@/components/ui'
import { api } from '@/lib/api'
import { roleLabel } from '@/lib/format'
import { useI18n } from '@/state/i18n'
import { useSession } from '@/state/session'
import { useAppTheme } from '@/state/theme'

export default function MoreScreen() {
  const { t } = useI18n()
  const { business, user, role, logout } = useSession()
  const { colors, spacing } = useAppTheme()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)

  const alertsQuery = useQuery({
    queryKey: ['stock', 'alerts'],
    queryFn: async () => unwrap(await api.GET('/v1/stock/alerts')),
  })
  const overdue = useMemo(() => alertsQuery.data?.length ?? 0, [alertsQuery.data])

  const links = [
    { href: '/reports', label: t('nav.reports'), hint: t('reports.overline'), icon: <BarChart3 size={20} color={colors.primary} />, tone: 'info' as const },
    { href: '/alerts', label: t('nav.alerts'), hint: `${overdue} ${t('alerts.lowStock')}`, icon: <AlertTriangle size={20} color={colors.warning} />, tone: 'warning' as const },
    { href: '/movements', label: t('nav.movements'), hint: t('stock.movements'), icon: <ArrowLeftRight size={20} color={colors.primary} />, tone: 'info' as const },
    { href: '/customers', label: t('nav.customers'), hint: t('customers.overline'), icon: <Users size={20} color={colors.primary} />, tone: 'info' as const },
    { href: '/settings', label: t('nav.settings'), hint: t('settings.subtitle'), icon: <Settings size={20} color={colors.primary} />, tone: 'info' as const },
  ]

  const signOut = async () => {
    setBusy(true)
    try {
      await logout()
      queryClient.clear()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page title={t('nav.more')} subtitle={t('more.overline')} overline={t('app.name')}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
          <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Txt size={20} weight="700" color={colors.onPrimary}>
              {business?.name.slice(0, 1).toUpperCase() ?? 'm'}
            </Txt>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="heading" numberOfLines={1}>
              {business?.name ?? t('app.name')}
            </Txt>
            <Txt variant="small" numberOfLines={1}>
              {user?.name ?? user?.email ?? ''}
            </Txt>
            <Badge label={roleLabel(t, role)} tone="neutral" />
          </View>
        </View>
      </Card>

      <Card padded={false}>
        {links.map((link, index) => (
          <Pressable
            key={link.href}
            accessibilityRole="button"
            accessibilityLabel={link.label}
            onPress={() => router.push(link.href as never)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing[3],
              paddingHorizontal: spacing[4],
              paddingVertical: 14,
              borderBottomWidth: index === links.length - 1 ? 0 : 1,
              borderBottomColor: colors.border,
              backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
            })}
          >
            <View style={{ width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: link.tone === 'warning' ? colors.warningBg : colors.infoBg }}>
              {link.icon}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt size={15} weight="700">
                {link.label}
              </Txt>
              <Txt variant="tiny" numberOfLines={1}>
                {link.hint}
              </Txt>
            </View>
            <ArrowRight size={18} color={colors.textMuted} />
          </Pressable>
        ))}
      </Card>

      <Card>
        <SectionTitle title={t('settings.appearance')} action={<FileText size={18} color={colors.textMuted} />} />
        <Txt variant="small">{t('settings.modeHint')}</Txt>
        <Button label={t('nav.settings')} variant="secondary" onPress={() => router.push('/settings')} fullWidth />
      </Card>

      <Button label={t('shell.signOut')} variant="danger" loading={busy} onPress={() => void signOut()} fullWidth />
      <Txt variant="tiny" center>
        {t('app.name')} · {t('more.about')} · v1.0.0
      </Txt>
    </Page>
  )
}
