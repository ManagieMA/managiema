import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import {
  AppSettingsSchema,
  ClientSchema,
  InvoiceSchema,
  MovementSchema,
  SaleSchema,
  SupplierSchema,
  TopSaleSchema,
  WorkspaceSchema,
  type Workspace,
} from './schemas'

const PublicConfigSchema = z.object({
  url: z.url(),
  anonKey: z.string().min(1),
})

export type SupabaseConfig = z.infer<typeof PublicConfigSchema>

export function createSupabaseClient(config: Partial<SupabaseConfig>): SupabaseClient | null {
  const parsed = PublicConfigSchema.safeParse(config)
  if (!parsed.success) return null
  return createClient(parsed.data.url, parsed.data.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'x-application-name': 'managie' } },
  })
}

const AppSettingsPatchSchema = AppSettingsSchema.partial()

const ProductRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  sku: z.string(),
  category: z.string(),
  stock: z.number().int(),
  min_stock: z.number().int(),
  price: z.coerce.number(),
  supplier: z.string(),
})

const ClientRowSchema = ClientSchema
const SupplierRowSchema = SupplierSchema
const SaleRowSchema = SaleSchema
const InvoiceRowSchema = InvoiceSchema
const MovementRowSchema = MovementSchema
const TopSaleRowSchema = TopSaleSchema

function parseRows<T>(schema: z.ZodType<T>, rows: unknown): T[] {
  if (rows === null) return []
  return z.array(schema).parse(rows)
}

/** Loads the fixed Supabase business contract. Returns null when unavailable or unseeded. */
export async function loadWorkspace(client: SupabaseClient | null): Promise<Workspace | null> {
  if (client === null) return null
  try {
    const [productsRes, movementsRes, salesRes, invoicesRes, clientsRes, suppliersRes, topRes] =
      await Promise.all([
        client.from('products').select('*').order('created_at', { ascending: true }),
        client.from('movements').select('*').order('created_at', { ascending: true }),
        client.from('sales').select('*').order('created_at', { ascending: false }),
        client.from('invoices').select('*').order('created_at', { ascending: false }),
        client.from('clients').select('*').order('created_at', { ascending: true }),
        client.from('suppliers').select('*').order('created_at', { ascending: true }),
        client.from('top_sales').select('*').order('qty', { ascending: false }),
      ])
    if (productsRes.error || salesRes.error || invoicesRes.error) return null
    const productRows = productsRes.data
    if (!Array.isArray(productRows) || productRows.length === 0) return null
    return WorkspaceSchema.parse({
      products: parseRows(ProductRowSchema, productRows).map((row) => ({
        id: row.id,
        name: row.name,
        sku: row.sku,
        category: row.category,
        stock: row.stock,
        min: row.min_stock,
        price: row.price,
        supplier: row.supplier,
      })),
      movements: parseRows(MovementRowSchema, movementsRes.data),
      sales: parseRows(SaleRowSchema, salesRes.data),
      invoices: parseRows(InvoiceRowSchema, invoicesRes.data),
      clients: parseRows(ClientRowSchema, clientsRes.data),
      suppliers: parseRows(SupplierRowSchema, suppliersRes.data),
      topSales: parseRows(TopSaleRowSchema, topRes.data),
    })
  } catch {
    return null
  }
}

export async function loadSettings(
  client: SupabaseClient | null,
): Promise<z.infer<typeof AppSettingsPatchSchema> | null> {
  if (client === null) return null
  try {
    const { data, error } = await client
      .from('app_settings')
      .select('data')
      .eq('id', 'default')
      .maybeSingle()
    if (error || data === null) return null
    return AppSettingsPatchSchema.parse(data.data)
  } catch {
    return null
  }
}

/**
 * Writes are disabled until the owner replaces the legacy global `app_settings`
 * row with an owner-scoped table and RLS policy. See SECURITY_AUDIT.md.
 */
export function saveSettings(
  _client: SupabaseClient | null,
  _settings: z.infer<typeof AppSettingsSchema>,
): Promise<boolean> {
  void _client
  void _settings
  return Promise.resolve(false)
}
