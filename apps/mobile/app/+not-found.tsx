import { useRouter } from 'expo-router'
import { Button, Page, Txt } from '@/components/ui'
import { useI18n } from '@/state/i18n'

export default function NotFound() {
  const { t } = useI18n()
  const router = useRouter()
  return (
    <Page title={t('common.errorTitle')} subtitle={t('common.errorMessage')}>
      <Txt variant="small">{t('common.emptyMessage')}</Txt>
      <Button label={t('nav.overview')} onPress={() => router.replace('/home')} />
    </Page>
  )
}
