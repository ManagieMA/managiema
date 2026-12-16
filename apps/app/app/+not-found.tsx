import { Link } from 'expo-router'
import { Text, View } from 'react-native'

export default function NotFound() {
  return (
    <View className="flex-1 items-center justify-center gap-4 bg-mist px-6 dark:bg-surfaceDark-0">
      <Text className="text-2xl font-bold text-ink dark:text-textOnDark">404</Text>
      <Link href="/home" className="text-sm font-semibold text-blue-600 dark:text-linkOnDark">
        managie.ma
      </Link>
    </View>
  )
}
