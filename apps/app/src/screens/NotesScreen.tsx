import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { ApiClientError, notesClient, type Note } from '../state/workspace'
import { Badge, Button, Card, ErrorState, Screen, SectionTitle } from '@managie/ui'
import { useState, type ReactNode } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { ScreenHeader } from '../components/AppShell'
import { useLocale } from '../state/locale'

export function NotesScreen() {
  const { t } = useLocale()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<Note | null>(null)

  const sessionQuery = useQuery({ queryKey: ['session'], queryFn: () => notesClient.session() })
  const notesQuery = useQuery({
    queryKey: ['notes'],
    queryFn: () => notesClient.list(),
    enabled: sessionQuery.data?.user != null && sessionQuery.data.mode !== 'setup',
  })
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['notes'] })

  const saveMutation = useMutation({
    mutationFn: async () => {
      const content = draft.trim()
      if (editing === null) await notesClient.create({ content })
      else await notesClient.update(editing.id, { content })
    },
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setDraft('')
      setEditing(null)
      invalidate()
    },
    onError: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
    },
  })
  const deleteMutation = useMutation({
    mutationFn: (id: string) => notesClient.remove(id),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      invalidate()
    },
  })

  const setupRequired = sessionQuery.data?.mode === 'setup'
  const signedOut = sessionQuery.data?.user == null
  const error = notesQuery.error ?? saveMutation.error ?? deleteMutation.error

  const errorMessage = (value: unknown): string => {
    if (value instanceof ApiClientError) return value.message
    return t('errors.loadFailed')
  }

  return (
    <Screen>
      <ScreenHeader title={t('notes.title')} subtitle={t('app.tagline')} />
      {setupRequired ? <Badge label={t('notes.setup')} tone="warning" /> : null}
      {signedOut ? <Badge label={t('notes.signInRequired')} tone="warning" /> : null}

      <Card>
        <SectionTitle title={editing === null ? t('common.create') : t('common.edit')} />
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={t('notes.placeholder')}
          accessibilityLabel={t('notes.placeholder')}
          multiline
          maxLength={1000}
          className="min-h-24 rounded-control border border-line bg-mist p-3 text-sm text-ink dark:border-lineDark dark:bg-surfaceDark-2 dark:text-white"
        />
        <View className="mt-3 flex-row gap-2">
          <Button
            label={t('common.save')}
            onPress={() => saveMutation.mutate()}
            disabled={draft.trim().length === 0}
          />
          {editing === null ? null : (
            <Button
              label={t('common.cancel')}
              variant="secondary"
              onPress={() => {
                setEditing(null)
                setDraft('')
              }}
            />
          )}
        </View>
      </Card>

      {error === null ? null : (
        <ErrorState
          title={t('common.errorTitle')}
          message={errorMessage(error)}
          retryLabel={t('common.retry')}
          onRetry={() => void notesQuery.refetch()}
        />
      )}

      <Card>
        <SectionTitle title={t('notes.title')} />
        {(notesQuery.data ?? []).map((note): ReactNode => (
          <View key={note.id} className="border-t border-line py-3 dark:border-lineDark">
            <Text className="text-sm text-ink dark:text-white">{note.content}</Text>
            <View className="mt-2 flex-row gap-2">
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setEditing(note)
                  setDraft(note.content)
                }}
                className="rounded-pill bg-blue-50 px-3 py-1.5 dark:bg-surfaceDark-2"
              >
                <Text className="text-xs font-bold text-blue-700 dark:text-linkOnDark">
                  {t('common.edit')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => deleteMutation.mutate(note.id)}
                className="rounded-pill bg-red-50 px-3 py-1.5"
              >
                <Text className="text-xs font-bold text-red-700">{t('common.delete')}</Text>
              </Pressable>
            </View>
          </View>
        ))}
        {notesQuery.data?.length === 0 ? (
          <Text className="text-sm text-text2">{t('notes.emptyMessage')}</Text>
        ) : null}
      </Card>
    </Screen>
  )
}
