//! Typed configuration for the API, validated at startup (fail fast with clear messages).
//!
//! Key names and descriptions are defined once in `config/env.manifest.json`.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

use std::collections::BTreeMap;
use std::fmt;
use std::path::Path;

/// Configuration errors.
#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    /// A required key is missing.
    #[error("missing required environment variable {0}")]
    Missing(&'static str),
    /// A key has an invalid value.
    #[error("invalid value for {key}: {reason}")]
    Invalid {
        /// Environment variable name.
        key: &'static str,
        /// Human explanation.
        reason: String,
    },
}

/// Runtime environment.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Environment {
    /// Local development.
    Development,
    /// Automated tests.
    Test,
    /// Production.
    Production,
}

impl Environment {
    /// Parse the `APP_ENV` value.
    pub fn parse(value: &str) -> Result<Self, ConfigError> {
        match value.to_ascii_lowercase().as_str() {
            "development" | "dev" => Ok(Self::Development),
            "test" => Ok(Self::Test),
            "production" | "prod" => Ok(Self::Production),
            _ => Err(ConfigError::Invalid {
                key: "APP_ENV",
                reason: "expected development, test or production".to_string(),
            }),
        }
    }

    /// True in production.
    #[must_use]
    pub const fn is_production(self) -> bool {
        matches!(self, Self::Production)
    }
}

/// Optional S3-compatible object storage configuration.
#[derive(Debug, Clone, Default)]
pub struct StorageConfig {
    /// Endpoint URL.
    pub endpoint: Option<String>,
    /// Bucket name.
    pub bucket: Option<String>,
    /// Access key id.
    pub access_key: Option<String>,
    /// Secret access key.
    pub secret_key: Option<String>,
    /// Public CDN base URL.
    pub cdn_url: Option<String>,
}

impl StorageConfig {
    /// True when every required field is present.
    #[must_use]
    pub fn is_configured(&self) -> bool {
        self.endpoint.is_some() && self.bucket.is_some() && self.access_key.is_some() && self.secret_key.is_some()
    }
}

/// Optional email configuration.
#[derive(Debug, Clone, Default)]
pub struct MailConfig {
    /// SMTP connection URL (`smtp://user:pass@host:1025`).
    pub smtp_url: Option<String>,
    /// Sender address.
    pub from: Option<String>,
}

impl MailConfig {
    /// True when SMTP is configured.
    #[must_use]
    pub fn is_configured(&self) -> bool {
        self.smtp_url.is_some() && self.from.is_some()
    }
}

/// Validated runtime settings.
#[derive(Clone)]
pub struct Settings {
    /// Environment name.
    pub env: Environment,
    /// PostgreSQL connection URL (secret).
    pub database_url: String,
    /// Socket address the API binds to (`127.0.0.1:8080`).
    pub bind: String,
    /// Public API base URL.
    pub public_api_url: String,
    /// Allowed browser origins for CORS.
    pub cors_origins: Vec<String>,
    /// Access/session token lifetime in minutes.
    pub session_ttl_minutes: i64,
    /// Refresh token lifetime in days.
    pub refresh_ttl_days: i64,
    /// Minimum supported client app version.
    pub min_app_version: String,
    /// Optional Valkey/Redis URL.
    pub redis_url: Option<String>,
    /// Optional S3 storage.
    pub storage: StorageConfig,
    /// Optional SMTP mail.
    pub mail: MailConfig,
    /// Optional Sentry DSN for the API.
    pub sentry_dsn: Option<String>,
    /// Expose the demo tenant endpoint (`POST /v1/auth/demo`).
    pub demo_mode: bool,
}

impl fmt::Debug for Settings {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        // Never print secrets.
        f.debug_struct("Settings")
            .field("env", &self.env)
            .field("database_url", &"<redacted>")
            .field("bind", &self.bind)
            .field("public_api_url", &self.public_api_url)
            .field("cors_origins", &self.cors_origins)
            .field("session_ttl_minutes", &self.session_ttl_minutes)
            .field("refresh_ttl_days", &self.refresh_ttl_days)
            .field("min_app_version", &self.min_app_version)
            .finish_non_exhaustive()
    }
}

fn is_http_url(value: &str) -> bool {
    (value.starts_with("http://") || value.starts_with("https://")) && value.len() > 8
}

fn is_postgres_url(value: &str) -> bool {
    value.starts_with("postgres://") || value.starts_with("postgresql://")
}

impl Settings {
    /// Load settings from a `key -> value` map (typically the process environment).
    pub fn from_map(values: &BTreeMap<String, String>) -> Result<Self, ConfigError> {
        let get = |key: &str| -> Option<String> {
            values
                .get(key)
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        };
        let required = |key: &'static str| -> Result<String, ConfigError> {
            get(key).ok_or(ConfigError::Missing(key))
        };
        let env = Environment::parse(&get("APP_ENV").unwrap_or_else(|| "development".to_string()))?;
        let database_url = required("DATABASE_URL")?;
        if !is_postgres_url(&database_url) {
            return Err(ConfigError::Invalid {
                key: "DATABASE_URL",
                reason: "expected a postgres:// URL".to_string(),
            });
        }
        let bind = get("API_BIND").unwrap_or_else(|| "127.0.0.1:8080".to_string());
        let public_api_url =
            get("PUBLIC_API_URL").unwrap_or_else(|| "http://127.0.0.1:8080".to_string());
        if !is_http_url(&public_api_url) {
            return Err(ConfigError::Invalid {
                key: "PUBLIC_API_URL",
                reason: "expected an http(s) URL".to_string(),
            });
        }
        let cors_origins: Vec<String> = get("CORS_ORIGINS")
            .unwrap_or_else(|| "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:8081,http://localhost:8081,http://127.0.0.1:8082,http://localhost:8082,tauri://localhost,http://tauri.localhost".to_string())
            .split(',')
            .map(|s| s.trim().trim_end_matches('/').to_string())
            .filter(|s| !s.is_empty())
            .collect();
        if env.is_production() && cors_origins.iter().any(|o| o.contains("localhost") || o.contains("127.0.0.1")) {
            return Err(ConfigError::Invalid {
                key: "CORS_ORIGINS",
                reason: "localhost origins are not allowed in production".to_string(),
            });
        }
        let parse_i64 = |key: &'static str, default: i64, min: i64, max: i64| -> Result<i64, ConfigError> {
            match get(key) {
                None => Ok(default),
                Some(raw) => {
                    let parsed: i64 = raw.parse().map_err(|_| ConfigError::Invalid {
                        key,
                        reason: "expected an integer".to_string(),
                    })?;
                    if parsed < min || parsed > max {
                        return Err(ConfigError::Invalid {
                            key,
                            reason: format!("expected a value between {min} and {max}"),
                        });
                    }
                    Ok(parsed)
                }
            }
        };
        let session_ttl_minutes = parse_i64("SESSION_TTL_MINUTES", 30, 5, 480)?;
        let refresh_ttl_days = parse_i64("REFRESH_TTL_DAYS", 30, 1, 365)?;
        if env.is_production() {
            if session_ttl_minutes > 240 {
                return Err(ConfigError::Invalid {
                    key: "SESSION_TTL_MINUTES",
                    reason: "must be <= 240 in production".to_string(),
                });
            }
            if !public_api_url.starts_with("https://") {
                return Err(ConfigError::Invalid {
                    key: "PUBLIC_API_URL",
                    reason: "https is required in production".to_string(),
                });
            }
        }
        Ok(Self {
            env,
            database_url,
            bind,
            public_api_url,
            cors_origins,
            session_ttl_minutes,
            refresh_ttl_days,
            min_app_version: get("MIN_APP_VERSION").unwrap_or_else(|| "0.1.0".to_string()),
            redis_url: get("REDIS_URL"),
            storage: StorageConfig {
                endpoint: get("S3_ENDPOINT"),
                bucket: get("S3_BUCKET"),
                access_key: get("S3_ACCESS_KEY"),
                secret_key: get("S3_SECRET_KEY"),
                cdn_url: get("S3_CDN_URL"),
            },
            mail: MailConfig {
                smtp_url: get("SMTP_URL"),
                from: get("MAIL_FROM"),
            },
            sentry_dsn: get("SENTRY_DSN_API"),
            demo_mode: match get("DEMO_MODE") {
                Some(raw) => match raw.as_str() {
                    "true" => true,
                    "false" => false,
                    _ => {
                        return Err(ConfigError::Invalid {
                            key: "DEMO_MODE",
                            reason: "expected true or false".to_string(),
                        })
                    }
                },
                None => !env.is_production(),
            },
        })
    }

    /// Load settings from the process environment, optionally loading a `.env` file.
    pub fn from_env() -> Result<Self, ConfigError> {
        let mut values: BTreeMap<String, String> = std::env::vars().collect();
        if let Some(path) = std::env::var_os("MANAGIE_ENV_FILE") {
            load_env_file(Path::new(&path), &mut values);
        } else {
            load_env_file(Path::new(".env"), &mut values);
        }
        Self::from_map(&values)
    }
}

/// Parse a `.env` file into a map without overriding existing process variables.
pub fn load_env_file(path: &Path, into: &mut BTreeMap<String, String>) {
    let Ok(content) = std::fs::read_to_string(path) else {
        return;
    };
    for line in content.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim();
        if key.is_empty() || into.contains_key(key) {
            continue;
        }
        let mut value = value.trim().to_string();
        if value.len() >= 2
            && ((value.starts_with('"') && value.ends_with('"'))
                || (value.starts_with('\'') && value.ends_with('\'')))
        {
            value = value[1..value.len() - 1].to_string();
        }
        into.insert(key.to_string(), value);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> BTreeMap<String, String> {
        let mut map = BTreeMap::new();
        map.insert("DATABASE_URL".to_string(), "postgres://u:p@127.0.0.1:5432/db".to_string());
        map
    }

    #[test]
    fn loads_minimal_dev_settings() {
        let settings = Settings::from_map(&base()).unwrap();
        assert_eq!(settings.bind, "127.0.0.1:8080");
        assert_eq!(settings.session_ttl_minutes, 30);
        assert!(!format!("{settings:?}").contains("u:p"));
    }

    #[test]
    fn fails_fast_on_missing_or_invalid_values() {
        let empty = BTreeMap::new();
        assert!(matches!(Settings::from_map(&empty), Err(ConfigError::Missing("DATABASE_URL"))));
        let mut bad = base();
        bad.insert("DATABASE_URL".to_string(), "mysql://x".to_string());
        assert!(matches!(Settings::from_map(&bad), Err(ConfigError::Invalid { key: "DATABASE_URL", .. })));
        let mut prod = base();
        prod.insert("APP_ENV".to_string(), "production".to_string());
        assert!(matches!(Settings::from_map(&prod), Err(ConfigError::Invalid { key: "CORS_ORIGINS", .. })));
        prod.insert("CORS_ORIGINS".to_string(), "https://app.managie.ma".to_string());
        assert!(matches!(Settings::from_map(&prod), Err(ConfigError::Invalid { key: "PUBLIC_API_URL", .. })));
        prod.insert("PUBLIC_API_URL".to_string(), "https://api.managie.ma".to_string());
        assert!(Settings::from_map(&prod).is_ok());
    }
}
