export type Role = 'owner' | 'manager' | 'cashier' | 'accountant'

export type Permission =
  | 'business.manage'
  | 'users.manage'
  | 'settings.manage'
  | 'products.write'
  | 'stock.adjust'
  | 'stock.count'
  | 'suppliers.manage'
  | 'purchases.manage'
  | 'pos.sell'
  | 'sales.create'
  | 'sales.discount'
  | 'sales.refund'
  | 'cash.open'
  | 'cash.close'
  | 'invoices.issue'
  | 'invoices.credit'
  | 'payments.receive'
  | 'reports.read'
  | 'reports.export'
  | 'audit.read'

const matrix: Record<Role, readonly Permission[]> = {
  owner: [
    'business.manage',
    'users.manage',
    'settings.manage',
    'products.write',
    'stock.adjust',
    'stock.count',
    'suppliers.manage',
    'purchases.manage',
    'pos.sell',
    'sales.create',
    'sales.discount',
    'sales.refund',
    'cash.open',
    'cash.close',
    'invoices.issue',
    'invoices.credit',
    'payments.receive',
    'reports.read',
    'reports.export',
    'audit.read',
  ],
  manager: [
    'products.write',
    'stock.adjust',
    'stock.count',
    'suppliers.manage',
    'purchases.manage',
    'pos.sell',
    'sales.create',
    'sales.discount',
    'sales.refund',
    'cash.open',
    'cash.close',
    'invoices.issue',
    'invoices.credit',
    'payments.receive',
    'reports.read',
    'reports.export',
    'audit.read',
  ],
  cashier: ['pos.sell', 'sales.create', 'cash.open', 'payments.receive', 'invoices.issue'],
  accountant: ['reports.read', 'reports.export', 'audit.read'],
}

export function can(role: Role, permission: Permission): boolean {
  return matrix[role].includes(permission)
}

export function permissionsFor(role: Role): readonly Permission[] {
  return matrix[role]
}
