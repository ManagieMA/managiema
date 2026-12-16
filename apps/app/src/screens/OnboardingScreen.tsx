import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { parseAmountToCentimes } from '@managie/domain'
import { formatMessage } from '@managie/i18n'
import { Button, Card, ChoiceGroup, TextField } from '@managie/ui'
import { useDarkMode } from '../state/appearance'
import { useLocale } from '../state/locale'
import { useWorkspace, type BusinessType, type ProductInput } from '../state/workspace'

const businessTypes: readonly BusinessType[] = [
  'grocery',
  'superette',
  'cafe',
  'boutique',
  'wholesaler',
]

export function OnboardingScreen(): ReactNode {
  const { t, locale } = useLocale()
  const dark = useDarkMode()
  const { createBusiness, enterDemo } = useWorkspace()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [businessType, setBusinessType] = useState<BusinessType>('grocery')
  const [productName, setProductName] = useState('')
  const [productPrice, setProductPrice] = useState('')
  const [productStock, setProductStock] = useState('')
  const [error, setError] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)

  const hasProductDraft = productName.trim().length > 0

  async function finish(target: '/pos' | '/home'): Promise<void> {
    setBusy(true)
    let firstProduct: ProductInput | undefined
    if (hasProductDraft) {
      const price = parseAmountToCentimes(productPrice)
      if (!price.ok) {
        setError(t('onboarding.errorProduct'))
        setBusy(false)
        setStep(1)
        return
      }
      firstProduct = {
        nameFr: productName.trim(),
        nameAr: productName.trim(),
        sku: `ART-${Date.now().toString(36).toUpperCase()}`,
        barcodes: [],
        categoryId: 'cat-grocery',
        supplierId: '',
        unit: 'piece',
        purchasePrice: price.value,
        sellPrice: price.value,
        taxRateId: 'tva20',
        minStockMilli: 5_000,
        reorderQtyMilli: 10_000,
        initialStockMilli: Math.max(
          0,
          Math.round(Number(productStock.replace(',', '.') || '0') * 1000),
        ),
      }
    }
    try {
      await createBusiness(
        {
          name: name.trim(),
          type: businessType,
          ...(firstProduct === undefined ? {} : { firstProduct }),
        },
        target,
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-mist dark:bg-surfaceDark-0">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
        >
          <View className="items-center pt-2">
            <Image
              source={
                dark
                  ? require('../../assets/logo-dark.png')
                  : require('../../assets/logo-light.png')
              }
              style={{ width: 190, height: 44 }}
              resizeMode="contain"
              accessibilityLabel="managie.ma"
            />
            <Text className="mt-5 text-center text-2xl font-bold text-ink dark:text-textOnDark">
              {step === 0
                ? t('onboarding.title')
                : step === 1
                  ? t('onboarding.step2Title')
                  : t('onboarding.step3Title')}
            </Text>
            <Text className="mt-1 text-xs font-bold uppercase tracking-[1.5px] text-blue-600 dark:text-linkOnDark">
              {t('onboarding.overline')} ·{' '}
              {formatMessage(locale, 'onboarding.stepOf', { current: step + 1, total: 3 })}
            </Text>
            <View className="mt-4 flex-row items-center gap-1.5">
              {[0, 1, 2].map((index) => (
                <View
                  key={index}
                  className={`h-1.5 rounded-pill ${
                    index === step
                      ? 'w-7 bg-blue-500'
                      : index < step
                        ? 'w-4 bg-blue-300 dark:bg-blue-700'
                        : 'w-4 bg-blue-100 dark:bg-surfaceDark-2'
                  }`}
                />
              ))}
            </View>
          </View>

          <Card className="rounded-tile p-4">
            {step === 0 ? (
              <>
                <Text className="mb-3 text-sm text-text2 dark:text-textOnDark2">
                  {t('onboarding.step1Desc')}
                </Text>
                <View className="gap-3">
                  <TextField
                    label={t('onboarding.businessName')}
                    value={name}
                    onChangeText={setName}
                    placeholder={t('onboarding.businessName')}
                  />
                  <ChoiceGroup
                    label={t('onboarding.businessType')}
                    value={businessType}
                    options={businessTypes}
                    onChange={setBusinessType}
                    labelFor={(type) =>
                      t(
                        type === 'grocery'
                          ? 'onboarding.grocery'
                          : type === 'superette'
                            ? 'onboarding.superette'
                            : type === 'cafe'
                              ? 'onboarding.cafe'
                              : type === 'boutique'
                                ? 'onboarding.boutique'
                                : 'onboarding.wholesaler',
                      )
                    }
                  />
                </View>
                {error === undefined ? null : (
                  <Text className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</Text>
                )}
                <View className="mt-4">
                  <Button
                    label={t('common.next')}
                    icon={<ArrowRight size={16} color="#FFFFFF" />}
                    onPress={() => {
                      if (name.trim().length === 0) {
                        setError(t('onboarding.errorName'))
                        return
                      }
                      setError(undefined)
                      setStep(1)
                    }}
                    fullWidth
                  />
                </View>
              </>
            ) : step === 1 ? (
              <>
                <Text className="mb-3 text-sm text-text2 dark:text-textOnDark2">
                  {t('onboarding.step2Desc')}
                </Text>
                <View className="gap-3">
                  <TextField
                    label={t('onboarding.productName')}
                    value={productName}
                    onChangeText={setProductName}
                  />
                  <TextField
                    label={t('onboarding.productPrice')}
                    value={productPrice}
                    onChangeText={setProductPrice}
                    keyboardType="decimal-pad"
                    placeholder="0,00"
                  />
                  <TextField
                    label={t('onboarding.productStock')}
                    value={productStock}
                    onChangeText={setProductStock}
                    keyboardType="decimal-pad"
                    placeholder="0"
                  />
                </View>
                {error === undefined ? null : (
                  <Text className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</Text>
                )}
                <View className="mt-4 gap-2">
                  <Button
                    label={t('common.next')}
                    icon={<ArrowRight size={16} color="#FFFFFF" />}
                    onPress={() => {
                      if (productName.trim().length > 0) {
                        const price = parseAmountToCentimes(productPrice)
                        if (!price.ok || Number(price.value) <= 0) {
                          setError(t('onboarding.errorProduct'))
                          return
                        }
                      }
                      setError(undefined)
                      setStep(2)
                    }}
                    fullWidth
                  />
                  <Button
                    label={t('onboarding.skipProduct')}
                    variant="ghost"
                    onPress={() => {
                      setProductName('')
                      setProductPrice('')
                      setProductStock('')
                      setError(undefined)
                      setStep(2)
                    }}
                    fullWidth
                  />
                  <Button
                    label={t('common.back')}
                    variant="secondary"
                    icon={<ArrowLeft size={16} color={dark ? '#E8ECF8' : '#0E1330'} />}
                    onPress={() => setStep(0)}
                    fullWidth
                  />
                </View>
              </>
            ) : (
              <>
                <View className="items-center py-2">
                  <CheckCircle2 size={40} color="#047857" />
                  <Text className="mt-2 text-center text-sm text-text2 dark:text-textOnDark2">
                    {t('onboarding.step3Desc')}
                  </Text>
                </View>
                <View className="gap-2">
                  <Button
                    label={t('onboarding.startSelling')}
                    loading={busy}
                    onPress={() => void finish('/pos')}
                    fullWidth
                  />
                  <Button
                    label={t('onboarding.finish')}
                    variant="secondary"
                    loading={busy}
                    onPress={() => void finish('/home')}
                    fullWidth
                  />
                  <Button
                    label={t('common.back')}
                    variant="ghost"
                    icon={<ArrowLeft size={16} color={dark ? '#E8ECF8' : '#0E1330'} />}
                    onPress={() => setStep(1)}
                    fullWidth
                  />
                </View>
              </>
            )}
          </Card>

          <View className="items-center gap-2">
            <Button
              label={t('onboarding.demoLink')}
              variant="ghost"
              onPress={() => {
                void enterDemo('/home')
              }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

export function OnboardingLoading(): ReactNode {
  const { t } = useLocale()
  return (
    <SafeAreaView className="flex-1 items-center justify-center bg-mist dark:bg-surfaceDark-0">
      <Text className="text-base font-semibold text-ink dark:text-textOnDark">
        {t('common.loading')}
      </Text>
    </SafeAreaView>
  )
}
