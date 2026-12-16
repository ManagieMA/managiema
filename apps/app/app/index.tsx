import { Redirect } from 'expo-router'
import { useWorkspace } from '../src/state/workspace'

export default function Index() {
  const startTarget = useWorkspace((state) => state.startTarget)
  return <Redirect href={startTarget} />
}
