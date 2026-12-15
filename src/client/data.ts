export type Product = {
  id: string
  name: string
  sku: string
  category: string
  stock: number
  min: number
  price: number
  supplier: string
}

export const products: Product[] = [
  { id: 'p1', name: 'Huile de table Lesieur 5L', sku: 'LES-5L', category: 'Épicerie', stock: 18, min: 24, price: 89, supplier: 'Lesieur Maroc' },
  { id: 'p2', name: 'Farine Marion 10kg', sku: 'MAR-10K', category: 'Épicerie', stock: 42, min: 20, price: 78, supplier: 'Marion Distribution' },
  { id: 'p3', name: 'Sucre Cosumar 1kg', sku: 'COS-1K', category: 'Épicerie', stock: 6, min: 30, price: 9.5, supplier: 'Cosumar' },
  { id: 'p4', name: 'Thé Sultan 200g', sku: 'SUL-200', category: 'Boissons', stock: 96, min: 40, price: 24, supplier: 'Sultan Thé' },
  { id: 'p5', name: 'Lait Centrale 1L', sku: 'CEN-1L', category: 'Frais', stock: 34, min: 48, price: 8, supplier: 'Centrale Danone' },
  { id: 'p6', name: 'Coca-Cola 1.5L', sku: 'COC-15L', category: 'Boissons', stock: 120, min: 60, price: 11, supplier: 'Aïn Saïss' },
  { id: 'p7', name: 'Eau Sidi Ali 1.5L (x6)', sku: 'SID-6P', category: 'Boissons', stock: 8, min: 25, price: 34, supplier: 'Sidi Ali' },
  { id: 'p8', name: 'Café Dubois 250g', sku: 'DUB-250', category: 'Épicerie', stock: 27, min: 20, price: 46, supplier: 'Dubois Café' },
  { id: 'p9', name: 'Riz Tanit 1kg', sku: 'TAN-1K', category: 'Épicerie', stock: 65, min: 30, price: 14, supplier: 'Tanit Distribution' },
  { id: 'p10', name: 'Lessive Tide 2kg', sku: 'TID-2K', category: 'Entretien', stock: 12, min: 18, price: 32, supplier: 'P&G Maroc' },
  { id: 'p11', name: 'Couscous Dari 1kg', sku: 'DAR-1K', category: 'Épicerie', stock: 54, min: 25, price: 12, supplier: 'Dari' },
  { id: 'p12', name: 'Yaourt Jaouda x8', sku: 'JAO-8P', category: 'Frais', stock: 4, min: 15, price: 19, supplier: 'Jaouda' },
]

export type Movement = {
  id: string
  product: string
  type: 'Entrée' | 'Sortie'
  qty: number
  at: string
  by: string
}

export const movements: Movement[] = [
  { id: 'MV-2041', product: 'Coca-Cola 1.5L', type: 'Sortie', qty: 24, at: "Aujourd'hui · 10:42", by: 'Youssef B.' },
  { id: 'MV-2040', product: 'Farine Marion 10kg', type: 'Entrée', qty: 30, at: "Aujourd'hui · 09:15", by: 'Nadia E.' },
  { id: 'MV-2039', product: 'Thé Sultan 200g', type: 'Sortie', qty: 12, at: "Aujourd'hui · 08:51", by: 'Youssef B.' },
  { id: 'MV-2038', product: 'Eau Sidi Ali 1.5L (x6)', type: 'Sortie', qty: 9, at: 'Hier · 18:20', by: 'Hamza R.' },
  { id: 'MV-2037', product: 'Lait Centrale 1L', type: 'Entrée', qty: 48, at: 'Hier · 16:04', by: 'Nadia E.' },
  { id: 'MV-2036', product: 'Sucre Cosumar 1kg', type: 'Sortie', qty: 40, at: 'Hier · 11:37', by: 'Hamza R.' },
]

export type Sale = {
  id: string
  ref: string
  client: string
  items: number
  total: number
  at: string
  status: 'Payée' | 'En attente'
}

export const sales: Sale[] = [
  { id: 's1', ref: 'V-1042', client: 'Épicerie Al Baraka', items: 14, total: 1840, at: "Aujourd'hui · 10:48", status: 'Payée' },
  { id: 's2', ref: 'V-1041', client: 'Café Atlas', items: 6, total: 620, at: "Aujourd'hui · 09:32", status: 'Payée' },
  { id: 's3', ref: 'V-1040', client: 'Supérette Nour', items: 22, total: 3140, at: 'Hier · 17:10', status: 'En attente' },
  { id: 's4', ref: 'V-1039', client: 'Marché Central', items: 9, total: 980, at: 'Hier · 15:02', status: 'Payée' },
]

export type Invoice = {
  id: string
  ref: string
  client: string
  total: number
  due: string
  status: 'Payée' | 'En attente' | 'En retard'
}

export const invoices: Invoice[] = [
  { id: 'i1', ref: 'F-2026-118', client: 'Supérette Nour', total: 3140, due: '20 déc. 2026', status: 'En attente' },
  { id: 'i2', ref: 'F-2026-117', client: 'Épicerie Al Baraka', total: 1840, due: '18 déc. 2026', status: 'Payée' },
  { id: 'i3', ref: 'F-2026-116', client: 'Café Atlas', total: 620, due: '10 déc. 2026', status: 'En retard' },
  { id: 'i4', ref: 'F-2026-115', client: 'Marché Central', total: 980, due: '05 déc. 2026', status: 'Payée' },
]

export type Client = {
  id: string
  name: string
  city: string
  phone: string
  orders: number
  total: number
}

export const clients: Client[] = [
  { id: 'c1', name: 'Épicerie Al Baraka', city: 'Casablanca', phone: '06 61 24 78 90', orders: 24, total: 18400 },
  { id: 'c2', name: 'Supérette Nour', city: 'Rabat', phone: '06 12 45 63 21', orders: 18, total: 12960 },
  { id: 'c3', name: 'Café Atlas', city: 'Marrakech', phone: '06 77 09 33 12', orders: 11, total: 7480 },
  { id: 'c4', name: 'Marché Central', city: 'Fès', phone: '06 55 87 10 44', orders: 9, total: 5210 },
]

export type Supplier = {
  id: string
  name: string
  city: string
  phone: string
  products: number
}

export const suppliers: Supplier[] = [
  { id: 'f1', name: 'Lesieur Maroc', city: 'Casablanca', phone: '0522 34 56 78', products: 3 },
  { id: 'f2', name: 'Centrale Danone', city: 'Salé', phone: '0537 88 12 30', products: 2 },
  { id: 'f3', name: 'Cosumar', city: 'Casablanca', phone: '0522 90 11 22', products: 1 },
  { id: 'f4', name: 'Sidi Ali', city: 'Fès', phone: '0535 62 44 09', products: 1 },
  { id: 'f5', name: 'P&G Maroc', city: 'Mohammedia', phone: '0523 40 18 55', products: 1 },
]

export const topSales = [
  { name: 'Coca-Cola 1.5L', qty: 312 },
  { name: 'Thé Sultan 200g', qty: 248 },
  { name: 'Farine Marion 10kg', qty: 196 },
  { name: 'Riz Tanit 1kg', qty: 155 },
  { name: 'Lait Centrale 1L', qty: 132 },
]

// ⁦ ... ⁩ isolate the amount left-to-right so "2 460 DH" reads correctly in Arabic (RTL).
export const money = (value: number) =>
  `\u2066${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
    .format(value)
    .replace(/\u202f|\u00a0/g, ' ')} DH\u2069`
