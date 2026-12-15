import type { ReactElement } from 'react'
import { Button, Card, Screen, SectionTitle } from '@managie/ui'
import { Text } from 'react-native'
import { useLocale } from '../src/state/locale'

export default function ErrorBoundary({
  error,
  retry,
}: {
  readonly error: Error
  readonly retry: () => void
}): ReactElement {
  const { t } = useLocale()
  return (
    <Screen>
      <Card>
        <SectionTitle title={t('common.errorTitle')} hint={t('common.errorMessage')} />
        <Text className="text-sm text-text2 dark:text-textOnDark2">{error.message}</Text>
        <Button label={t('common.retry')} onPress={retry} />
      </Card>
    </Screen>
  )
}
