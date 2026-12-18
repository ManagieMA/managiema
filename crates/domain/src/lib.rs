//! Pure business rules for managie.ma.
//!
//! This crate has no I/O and forbids unsafe code. Every rule here was mined
//! from the legacy app and the previous TypeScript domain package; see
//! `docs/DOMAIN_RULES.md`.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

pub mod credit;
pub mod csv;
pub mod error;
pub mod identifiers;
pub mod invoice;
pub mod ledger;
pub mod modules;
pub mod money;
pub mod numbering;
pub mod permissions;
pub mod tax;
pub mod time;
pub mod words;

pub use error::DomainError;
pub use money::{Centimes, QuantityMilli};
