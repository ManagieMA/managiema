import { Redirect } from 'expo-router'
import { Splash } from '@/components/Splash'
import { useSession } from '@/state/session'

export default function Index() {
  const { status } = useSession()
  if (status === 'loading') return <Splash />
  return <Redirect href={status === 'signedIn' ? '/home' : '/login'} />
}
