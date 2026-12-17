//! Module registry and business-type presets.

use serde::{Deserialize, Serialize};

/// Product modules. Each declares which platforms support it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Module {
    /// Dashboard / KPIs.
    Dashboard,
    /// Catalogue (products, categories).
    Catalogue,
    /// Stock ledger, adjustments, counts, alerts.
    Stock,
    /// Point of sale.
    Pos,
    /// Sales documents (devis, BL, facture, avoir).
    Sales,
    /// Purchases and suppliers.
    Purchases,
    /// Clients and credit (ardoise).
    Clients,
    /// Reports and exports.
    Reports,
    /// Cash register sessions and Z report.
    Cash,
    /// Settings, team, billing.
    Settings,
}

/// Platforms that run managie.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Platform {
    /// Browser SPA.
    Web,
    /// Tauri desktop app.
    Desktop,
    /// Native mobile app.
    Mobile,
}

impl Module {
    /// Wire representation.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Dashboard => "dashboard",
            Self::Catalogue => "catalogue",
            Self::Stock => "stock",
            Self::Pos => "pos",
            Self::Sales => "sales",
            Self::Purchases => "purchases",
            Self::Clients => "clients",
            Self::Reports => "reports",
            Self::Cash => "cash",
            Self::Settings => "settings",
        }
    }

    /// Platforms supporting the module.
    #[must_use]
    pub const fn platforms(self) -> &'static [Platform] {
        match self {
            Self::Dashboard | Self::Catalogue | Self::Stock | Self::Pos | Self::Sales
            | Self::Purchases | Self::Clients | Self::Reports | Self::Cash | Self::Settings => {
                &[Platform::Web, Platform::Desktop, Platform::Mobile]
            }
        }
    }
}

/// Business type preset.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BusinessType {
    /// Épicerie.
    Epicerie,
    /// Supérette.
    Superette,
    /// Boutique.
    Boutique,
    /// Quincaillerie.
    Quincaillerie,
    /// Grossiste.
    Grossiste,
    /// Small distributor.
    Distributeur,
}

impl BusinessType {
    /// Parse from wire string.
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "epicerie" => Some(Self::Epicerie),
            "superette" => Some(Self::Superette),
            "boutique" => Some(Self::Boutique),
            "quincaillerie" => Some(Self::Quincaillerie),
            "grossiste" => Some(Self::Grossiste),
            "distributeur" => Some(Self::Distributeur),
            _ => None,
        }
    }

    /// Wire representation.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Epicerie => "epicerie",
            Self::Superette => "superette",
            Self::Boutique => "boutique",
            Self::Quincaillerie => "quincaillerie",
            Self::Grossiste => "grossiste",
            Self::Distributeur => "distributeur",
        }
    }

    /// Modules enabled by default for this business type.
    #[must_use]
    pub const fn default_modules(self) -> &'static [Module] {
        match self {
            Self::Epicerie | Self::Superette => &[
                Module::Dashboard,
                Module::Catalogue,
                Module::Stock,
                Module::Pos,
                Module::Sales,
                Module::Purchases,
                Module::Clients,
                Module::Reports,
                Module::Cash,
                Module::Settings,
            ],
            Self::Boutique | Self::Quincaillerie => &[
                Module::Dashboard,
                Module::Catalogue,
                Module::Stock,
                Module::Pos,
                Module::Sales,
                Module::Purchases,
                Module::Clients,
                Module::Reports,
                Module::Cash,
                Module::Settings,
            ],
            Self::Grossiste | Self::Distributeur => &[
                Module::Dashboard,
                Module::Catalogue,
                Module::Stock,
                Module::Pos,
                Module::Sales,
                Module::Purchases,
                Module::Clients,
                Module::Reports,
                Module::Cash,
                Module::Settings,
            ],
        }
    }

    /// Whether wholesale documents (devis, BL) are on by default.
    #[must_use]
    pub const fn enables_wholesale(self) -> bool {
        matches!(self, Self::Grossiste | Self::Distributeur)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn presets_include_core_modules() {
        for value in ["epicerie", "superette", "boutique", "quincaillerie", "grossiste", "distributeur"] {
            let business_type = BusinessType::parse(value).unwrap();
            let modules = business_type.default_modules();
            assert!(modules.contains(&Module::Pos));
            assert!(modules.contains(&Module::Stock));
            assert!(modules.contains(&Module::Sales));
        }
        assert!(BusinessType::Grossiste.enables_wholesale());
        assert!(!BusinessType::Boutique.enables_wholesale());
    }
}
