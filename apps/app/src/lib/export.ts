import { Platform, Share } from 'react-native'

export async function shareText(title: string, message: string): Promise<void> {
  if (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      await navigator.share({ title, text: message })
      return
    } catch {
      // Fall through to the clipboard/download fallback.
    }
  }
  await Share.share({ title, message }).catch(() => undefined)
}

export async function downloadTextFile(
  filename: string,
  content: string,
  mime: string,
): Promise<void> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    URL.revokeObjectURL(url)
    return
  }
  await shareText(filename, content)
}

export function openWhatsApp(phone: string | undefined, message: string): void {
  const digits = (phone ?? '').replace(/[^\d]/g, '')
  const url =
    digits.length > 0
      ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer')
    return
  }
  void import('react-native').then(({ Linking }) => Linking.openURL(url))
}
