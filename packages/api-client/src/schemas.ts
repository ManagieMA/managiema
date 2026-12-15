import { z } from 'zod'

export const NoteSchema = z.object({
  id: z.string().min(1),
  content: z.string().min(1).max(1000),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
})
export type Note = z.infer<typeof NoteSchema>

export const SessionUserSchema = z.object({
  sub: z.string().min(1),
  name: z.string().optional(),
  email: z.email().optional(),
})
export type SessionUser = z.infer<typeof SessionUserSchema>

export const SessionSchema = z.object({
  user: SessionUserSchema.nullable(),
  mode: z.enum(['local', 'token', 'setup']),
  database: z.boolean(),
})
export type Session = z.infer<typeof SessionSchema>

export const ProductSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sku: z.string(),
  category: z.string(),
  stock: z.number().int(),
  min: z.number().int(),
  price: z.number().nonnegative(),
  supplier: z.string(),
})
export type Product = z.infer<typeof ProductSchema>

export const MovementSchema = z.object({
  id: z.string().min(1),
  product: z.string().min(1),
  type: z.enum(['Entrée', 'Sortie']),
  qty: z.number().int(),
  at: z.string(),
  by: z.string(),
})
export type Movement = z.infer<typeof MovementSchema>

export const SaleSchema = z.object({
  id: z.string().min(1),
  ref: z.string().min(1),
  client: z.string().min(1),
  items: z.number().int().nonnegative(),
  total: z.number().nonnegative(),
  at: z.string(),
  status: z.enum(['Payée', 'En attente']),
})
export type Sale = z.infer<typeof SaleSchema>

export const InvoiceSchema = z.object({
  id: z.string().min(1),
  ref: z.string().min(1),
  client: z.string().min(1),
  total: z.number().nonnegative(),
  due: z.string(),
  status: z.enum(['Payée', 'En attente', 'En retard']),
})
export type Invoice = z.infer<typeof InvoiceSchema>

export const ClientSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string(),
  phone: z.string(),
  orders: z.number().int().nonnegative(),
  total: z.number().nonnegative(),
})
export type Client = z.infer<typeof ClientSchema>

export const SupplierSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string(),
  phone: z.string(),
  products: z.number().int().nonnegative(),
})
export type Supplier = z.infer<typeof SupplierSchema>

export const TopSaleSchema = z.object({
  name: z.string().min(1),
  qty: z.number().int().nonnegative(),
})
export type TopSale = z.infer<typeof TopSaleSchema>

export const WorkspaceSchema = z.object({
  products: z.array(ProductSchema),
  movements: z.array(MovementSchema),
  sales: z.array(SaleSchema),
  invoices: z.array(InvoiceSchema),
  clients: z.array(ClientSchema),
  suppliers: z.array(SupplierSchema),
  topSales: z.array(TopSaleSchema),
})
export type Workspace = z.infer<typeof WorkspaceSchema>

export const AppSettingsSchema = z.object({
  companyName: z.string(),
  city: z.string(),
  ice: z.string(),
  currency: z.string(),
  threshold: z.string(),
  unit: z.string(),
  autoThreshold: z.boolean(),
  lowStock: z.boolean(),
  dailyReport: z.boolean(),
  lateInvoice: z.boolean(),
  notifEmail: z.email(),
  invoicePrefix: z.string(),
  tva: z.string(),
  dueDays: z.string(),
})
export type AppSettings = z.infer<typeof AppSettingsSchema>

export const NoteWriteSchema = z.strictObject({
  content: z.string().trim().min(1).max(1000),
})
export type NoteWrite = z.infer<typeof NoteWriteSchema>

export const NoteListResponseSchema = z.object({ notes: z.array(NoteSchema) })
export const NoteMutationResponseSchema = z.object({ note: NoteSchema })
export const NoteDeleteResponseSchema = z.object({ ok: z.literal(true) })
export const ErrorResponseSchema = z.object({ error: z.string().min(1) })
