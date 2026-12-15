import { z } from 'zod'

export const PublicEnvSchema = z.object({
  EXPO_PUBLIC_API_URL: z.url().default('http://localhost:8787'),
  EXPO_PUBLIC_SUPABASE_URL: z.union([z.literal(''), z.url()]).default(''),
  EXPO_PUBLIC_SUPABASE_ANON_KEY: z.string().default(''),
})

export type PublicEnv = z.infer<typeof PublicEnvSchema>

export interface PublicConfig {
  readonly apiUrl: string
  readonly supabaseUrl: string | undefined
  readonly supabaseAnonKey: string | undefined
}

export function readPublicConfig(source: Record<string, string | undefined>): PublicConfig {
  const parsed = PublicEnvSchema.parse(source)
  return {
    apiUrl: parsed.EXPO_PUBLIC_API_URL.replace(/\/$/, ''),
    supabaseUrl:
      parsed.EXPO_PUBLIC_SUPABASE_URL === '' ? undefined : parsed.EXPO_PUBLIC_SUPABASE_URL,
    supabaseAnonKey:
      parsed.EXPO_PUBLIC_SUPABASE_ANON_KEY === ''
        ? undefined
        : parsed.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  }
}
