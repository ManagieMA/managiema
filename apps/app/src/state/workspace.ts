import {
  ApiClientError,
  AppSettingsSchema,
  createNotesClient,
  createSupabaseClient,
  defaultSettings,
  demoWorkspace,
  loadSettings,
  loadWorkspace,
  saveSettings,
  type AppSettings,
  type Workspace,
} from '@managie/api-client'
import { readPublicConfig } from '@managie/config'
import { create } from 'zustand'

const config = readPublicConfig(process.env)

export const publicConfig = config
export const supabase = createSupabaseClient({
  url: config.supabaseUrl ?? '',
  anonKey: config.supabaseAnonKey ?? '',
})
export const notesClient = createNotesClient(config.apiUrl)

export { ApiClientError }
export type { Note } from '@managie/api-client'

interface WorkspaceState {
  readonly workspace: Workspace
  readonly settings: AppSettings
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  readonly initialized: boolean
  readonly storageMode: 'demo' | 'supabase'
  initialize: () => Promise<void>
  updateSettings: (patch: Partial<AppSettings>) => void
}

let saveTimer: ReturnType<typeof setTimeout> | undefined

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  workspace: demoWorkspace,
  settings: defaultSettings,
  status: 'idle',
  initialized: false,
  storageMode: supabase === null ? 'demo' : 'supabase',

  initialize: async () => {
    if (get().initialized || get().status === 'loading') return
    set({ status: 'loading' })
    const [workspace, settings] = await Promise.all([
      loadWorkspace(supabase),
      loadSettings(supabase),
    ])
    set({
      workspace: workspace ?? demoWorkspace,
      settings:
        settings === null
          ? get().settings
          : AppSettingsSchema.parse({ ...get().settings, ...settings }),
      status: 'ready',
      initialized: true,
      storageMode:
        workspace === null && supabase !== null ? 'demo' : supabase === null ? 'demo' : 'supabase',
    })
  },

  updateSettings: (patch) => {
    const next = AppSettingsSchema.parse({ ...get().settings, ...patch })
    set({ settings: next })
    if (saveTimer !== undefined) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      void saveSettings(supabase, next)
    }, 600)
  },
}))
