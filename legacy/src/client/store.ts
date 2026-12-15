import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import {
  clients,
  invoices,
  movements,
  products,
  sales,
  suppliers,
  topSales,
  type Client,
  type Invoice,
  type Movement,
  type Product,
  type Sale,
  type Supplier,
} from './data'

export type Workspace = {
  products: Product[]
  movements: Movement[]
  sales: Sale[]
  invoices: Invoice[]
  clients: Client[]
  suppliers: Supplier[]
  topSales: { name: string; qty: number }[]
}

export const demoWorkspace: Workspace = {
  products,
  movements,
  sales,
  invoices,
  clients,
  suppliers,
  topSales,
}

export type AppSettings = {
  companyName: string
  city: string
  ice: string
  currency: string
  threshold: string
  unit: string
  autoThreshold: boolean
  lowStock: boolean
  dailyReport: boolean
  lateInvoice: boolean
  notifEmail: string
  invoicePrefix: string
  tva: string
  dueDays: string
}

export const defaultSettings: AppSettings = {
  companyName: 'Managie SARL',
  city: 'Casablanca, Maroc',
  ice: '0024 5678 0000 9',
  currency: 'MAD',
  threshold: '30',
  unit: 'Pièce',
  autoThreshold: true,
  lowStock: true,
  dailyReport: false,
  lateInvoice: true,
  notifEmail: 'contact@managie.ma',
  invoicePrefix: 'FAC-2026-',
  tva: '20',
  dueDays: '30',
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Null when the Supabase environment variables are not set: the app then runs on demo data. */
export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null

export const storageMode: 'supabase' | 'demo' = supabase ? 'supabase' : 'demo'

type ProductRow = {
  id: string
  name: string
  sku: string
  category: string
  stock: number
  min_stock: number
  price: number
  supplier: string
}

type MovementRow = {
  id: string
  product: string
  type: Movement['type']
  qty: number
  at: string
  by: string
}

type TopSaleRow = { name: string; qty: number }

/**
 * Load the whole workspace from Supabase.
 * Returns null when Supabase is not configured or when there is no seeded data.
 */
export async function loadWorkspace(): Promise<Workspace | null> {
  if (!supabase) return null
  try {
    const [productsRes, movementsRes, salesRes, invoicesRes, clientsRes, suppliersRes, topRes] =
      await Promise.all([
        supabase.from('products').select('*').order('created_at', { ascending: true }),
        supabase.from('movements').select('*').order('created_at', { ascending: true }),
        supabase.from('sales').select('*').order('created_at', { ascending: false }),
        supabase.from('invoices').select('*').order('created_at', { ascending: false }),
        supabase.from('clients').select('*').order('created_at', { ascending: true }),
        supabase.from('suppliers').select('*').order('created_at', { ascending: true }),
        supabase.from('top_sales').select('*').order('qty', { ascending: false }),
      ])
    if (productsRes.error) return null
    if (!productsRes.data?.length) return null
    return {
      products: (productsRes.data as ProductRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        sku: row.sku,
        category: row.category,
        stock: row.stock,
        min: row.min_stock,
        price: Number(row.price),
        supplier: row.supplier,
      })),
      movements: (movementsRes.data ?? []) as MovementRow[],
      sales: (salesRes.data ?? []) as Sale[],
      invoices: (invoicesRes.data ?? []) as Invoice[],
      clients: (clientsRes.data ?? []) as Client[],
      suppliers: (suppliersRes.data ?? []) as Supplier[],
      topSales: (topRes.data ?? []) as TopSaleRow[],
    }
  } catch {
    return null
  }
}

export async function loadSettings(): Promise<Partial<AppSettings> | null> {
  if (!supabase) return null
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('data')
      .eq('id', 'default')
      .maybeSingle()
    if (error || !data?.data) return null
    return data.data as Partial<AppSettings>
  } catch {
    return null
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (!supabase) return
  try {
    await supabase
      .from('app_settings')
      .upsert({ id: 'default', data: settings, updated_at: new Date().toISOString() })
  } catch {
    // Demo: keep the change in memory when the network is down.
  }
}
