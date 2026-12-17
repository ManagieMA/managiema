//! Roles and the permission matrix.

use serde::{Deserialize, Serialize};

/// Business role of a user.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    /// Business owner: all permissions.
    Owner,
    /// Store manager: everything except business/user/settings management.
    Manager,
    /// Cashier: POS, sales, opening cash, receiving payments, issuing invoices.
    Cashier,
    /// Accountant: read/export reports and audit log.
    Accountant,
}

impl Role {
    /// Parse from wire string.
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "owner" => Some(Self::Owner),
            "manager" => Some(Self::Manager),
            "cashier" => Some(Self::Cashier),
            "accountant" => Some(Self::Accountant),
            _ => None,
        }
    }

    /// Wire representation.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Owner => "owner",
            Self::Manager => "manager",
            Self::Cashier => "cashier",
            Self::Accountant => "accountant",
        }
    }
}

/// Permission identifiers used by the API authorization checks.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Permission {
    /// Manage business profile and modules.
    BusinessManage,
    /// Invite/remove users and roles.
    UsersManage,
    /// Change settings (TVA, numbering, stock rules).
    SettingsManage,
    /// Create/edit products and categories.
    ProductsWrite,
    /// Adjust stock.
    StockAdjust,
    /// Record inventory counts.
    StockCount,
    /// Manage suppliers.
    SuppliersManage,
    /// Create purchases and goods receipts.
    PurchasesManage,
    /// Sell at the POS.
    PosSell,
    /// Create sales documents.
    SalesCreate,
    /// Apply discounts.
    SalesDiscount,
    /// Refund or credit a sale.
    SalesRefund,
    /// Open a cash session.
    CashOpen,
    /// Close a cash session.
    CashClose,
    /// Issue invoices.
    InvoicesIssue,
    /// Issue credit notes (avoir).
    InvoicesCredit,
    /// Record customer payments.
    PaymentsReceive,
    /// Read reports.
    ReportsRead,
    /// Export reports.
    ReportsExport,
    /// Read the audit log.
    AuditRead,
}

const OWNER: &[Permission] = &[
    Permission::BusinessManage,
    Permission::UsersManage,
    Permission::SettingsManage,
    Permission::ProductsWrite,
    Permission::StockAdjust,
    Permission::StockCount,
    Permission::SuppliersManage,
    Permission::PurchasesManage,
    Permission::PosSell,
    Permission::SalesCreate,
    Permission::SalesDiscount,
    Permission::SalesRefund,
    Permission::CashOpen,
    Permission::CashClose,
    Permission::InvoicesIssue,
    Permission::InvoicesCredit,
    Permission::PaymentsReceive,
    Permission::ReportsRead,
    Permission::ReportsExport,
    Permission::AuditRead,
];

const MANAGER: &[Permission] = &[
    Permission::ProductsWrite,
    Permission::StockAdjust,
    Permission::StockCount,
    Permission::SuppliersManage,
    Permission::PurchasesManage,
    Permission::PosSell,
    Permission::SalesCreate,
    Permission::SalesDiscount,
    Permission::SalesRefund,
    Permission::CashOpen,
    Permission::CashClose,
    Permission::InvoicesIssue,
    Permission::InvoicesCredit,
    Permission::PaymentsReceive,
    Permission::ReportsRead,
    Permission::ReportsExport,
    Permission::AuditRead,
];

const CASHIER: &[Permission] = &[
    Permission::PosSell,
    Permission::SalesCreate,
    Permission::CashOpen,
    Permission::PaymentsReceive,
    Permission::InvoicesIssue,
];

const ACCOUNTANT: &[Permission] = &[
    Permission::ReportsRead,
    Permission::ReportsExport,
    Permission::AuditRead,
];

/// Permissions granted to a role.
#[must_use]
pub fn permissions_for(role: Role) -> &'static [Permission] {
    match role {
        Role::Owner => OWNER,
        Role::Manager => MANAGER,
        Role::Cashier => CASHIER,
        Role::Accountant => ACCOUNTANT,
    }
}

/// Check whether a role holds a permission.
#[must_use]
pub fn can(role: Role, permission: Permission) -> bool {
    permissions_for(role).contains(&permission)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matrix_matches_legacy() {
        assert!(can(Role::Owner, Permission::BusinessManage));
        assert!(!can(Role::Manager, Permission::BusinessManage));
        assert!(can(Role::Manager, Permission::InvoicesCredit));
        assert!(can(Role::Cashier, Permission::PosSell));
        assert!(!can(Role::Cashier, Permission::ReportsRead));
        assert!(can(Role::Accountant, Permission::ReportsExport));
        assert!(!can(Role::Accountant, Permission::PosSell));
    }
}
