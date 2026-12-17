//! Client credit (ardoise): payment methods, FIFO allocation, balances, overdue.

use crate::error::DomainError;
use crate::money::Centimes;
use serde::{Deserialize, Serialize};

/// Payment methods supported by the product.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaymentMethod {
    /// Cash (espèces).
    Cash,
    /// Card via TPE (carte).
    Card,
    /// Cheque (chèque).
    Cheque,
    /// Bank transfer (virement).
    Transfer,
    /// Bill of exchange (effet).
    BillOfExchange,
    /// Mobile wallet.
    MobileWallet,
    /// Client credit (ardoise).
    Credit,
}

impl PaymentMethod {
    /// Parse from a lowercase wire string.
    pub fn parse(value: &str) -> Result<Self, DomainError> {
        match value {
            "cash" => Ok(Self::Cash),
            "card" => Ok(Self::Card),
            "cheque" => Ok(Self::Cheque),
            "transfer" => Ok(Self::Transfer),
            "bill_of_exchange" => Ok(Self::BillOfExchange),
            "mobile_wallet" => Ok(Self::MobileWallet),
            "credit" => Ok(Self::Credit),
            other => Err(DomainError::Validation(format!(
                "invalid payment method: {other}"
            ))),
        }
    }

    /// Wire representation.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Cash => "cash",
            Self::Card => "card",
            Self::Cheque => "cheque",
            Self::Transfer => "transfer",
            Self::BillOfExchange => "bill_of_exchange",
            Self::MobileWallet => "mobile_wallet",
            Self::Credit => "credit",
        }
    }
}

/// Amount due on an invoice.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct InvoiceBalance {
    /// Invoice (document) identifier.
    pub id: String,
    /// Issue timestamp (RFC 3339).
    pub issued_at: String,
    /// Due date (`YYYY-MM-DD`).
    pub due_date: String,
    /// Invoice gross total.
    pub total: Centimes,
    /// Amount already paid.
    pub paid: Centimes,
}

/// One allocation of a payment to an invoice.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaymentAllocation {
    /// Invoice identifier.
    pub invoice_id: String,
    /// Allocated amount.
    pub amount: Centimes,
}

/// Result of allocating a payment.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AllocationResult {
    /// Allocations in FIFO order.
    pub allocations: Vec<PaymentAllocation>,
    /// Amount that could not be allocated.
    pub unallocated: Centimes,
    /// Invoices with updated paid amounts.
    pub invoices: Vec<InvoiceBalance>,
}

/// Remaining amount on an invoice (never negative).
#[must_use]
pub fn invoice_remaining(invoice: &InvoiceBalance) -> Centimes {
    let remaining = invoice.total.value() - invoice.paid.value();
    Centimes(remaining.max(0))
}

/// Customer balance = sum of invoice remainders.
pub fn customer_balance(invoices: &[InvoiceBalance]) -> Result<Centimes, DomainError> {
    Centimes::sum_iter(invoices.iter().map(invoice_remaining))
}

/// Allocate a payment to the oldest unpaid invoices first (FIFO by due date,
/// issue time, then id).
pub fn allocate_payment(
    invoices: &[InvoiceBalance],
    amount: Centimes,
) -> Result<AllocationResult, DomainError> {
    if amount.value() < 0 {
        return Err(DomainError::Validation(
            "payment amount must be non-negative".to_string(),
        ));
    }
    let mut ordered = invoices.to_vec();
    ordered.sort_by(|a, b| {
        a.due_date
            .cmp(&b.due_date)
            .then_with(|| a.issued_at.cmp(&b.issued_at))
            .then_with(|| a.id.cmp(&b.id))
    });
    let mut remaining = amount;
    let mut allocations = Vec::new();
    for invoice in &mut ordered {
        let outstanding = invoice_remaining(invoice);
        if remaining.value() <= 0 || outstanding.value() <= 0 {
            continue;
        }
        let applied = Centimes(remaining.value().min(outstanding.value()));
        remaining = remaining.checked_sub(applied)?;
        allocations.push(PaymentAllocation {
            invoice_id: invoice.id.clone(),
            amount: applied,
        });
        invoice.paid = invoice.paid.checked_add(applied)?;
    }
    Ok(AllocationResult {
        allocations,
        unallocated: remaining,
        invoices: ordered,
    })
}

/// Credit still available on a customer limit.
#[must_use]
pub fn credit_available(credit_limit: Centimes, balance: Centimes) -> Centimes {
    Centimes((credit_limit.value() - balance.value()).max(0))
}

/// True when the invoice has a remainder and its due date is before `as_of_date`.
#[must_use]
pub fn is_overdue(invoice: &InvoiceBalance, as_of_date: &str) -> bool {
    invoice_remaining(invoice).value() > 0 && invoice.due_date.as_str() < as_of_date
}

#[cfg(test)]
mod tests {
    use super::*;

    fn inv(id: &str, due: &str, total: i64, paid: i64) -> InvoiceBalance {
        InvoiceBalance {
            id: id.to_string(),
            issued_at: "2026-12-01T10:00:00Z".to_string(),
            due_date: due.to_string(),
            total: Centimes(total),
            paid: Centimes(paid),
        }
    }

    #[test]
    fn allocates_oldest_first() {
        let invoices = vec![
            inv("b", "2026-12-20", 5000, 0),
            inv("a", "2026-12-10", 3000, 1000),
            inv("c", "2026-12-20", 4000, 0),
        ];
        let result = allocate_payment(&invoices, Centimes(6000)).unwrap();
        assert_eq!(
            result.allocations,
            vec![
                PaymentAllocation { invoice_id: "a".to_string(), amount: Centimes(2000) },
                PaymentAllocation { invoice_id: "b".to_string(), amount: Centimes(4000) },
            ]
        );
        assert_eq!(result.unallocated, Centimes::ZERO);
    }

    #[test]
    fn reports_unallocated_overflow() {
        let result = allocate_payment(&[inv("a", "2026-12-10", 3000, 0)], Centimes(5000)).unwrap();
        assert_eq!(result.unallocated, Centimes(2000));
    }

    #[test]
    fn balances_and_overdue() {
        let invoices = vec![inv("a", "2026-12-10", 3000, 1000), inv("b", "2026-12-20", 4000, 4000)];
        assert_eq!(customer_balance(&invoices).unwrap(), Centimes(2000));
        assert!(is_overdue(&invoices[0], "2026-12-11"));
        assert!(!is_overdue(&invoices[0], "2026-12-10"));
        assert!(!is_overdue(&invoices[1], "2026-12-30"));
        assert_eq!(credit_available(Centimes(5000), Centimes(9000)), Centimes::ZERO);
        assert_eq!(credit_available(Centimes(5000), Centimes(2000)), Centimes(3000));
    }
}
