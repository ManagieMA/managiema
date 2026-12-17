//! Observability: structured logs (no PII) and a small metrics registry.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

/// Initialize tracing. JSON logs are used in production; compact text otherwise.
pub fn init_tracing(production: bool) {
    let filter = tracing_subscriber::EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info,tower_http=info,sqlx=warn"));
    if production {
        let _ = tracing_subscriber::fmt()
            .json()
            .with_env_filter(filter)
            .with_current_span(false)
            .try_init();
    } else {
        let _ = tracing_subscriber::fmt().with_env_filter(filter).try_init();
    }
}

/// Process metrics exported in Prometheus text format.
#[derive(Debug, Default)]
pub struct Metrics {
    requests_total: AtomicU64,
    request_errors_total: AtomicU64,
    sync_pushes_total: AtomicU64,
    sales_total: AtomicU64,
}

impl Metrics {
    /// Create a zeroed registry.
    #[must_use]
    pub fn new() -> Arc<Self> {
        Arc::new(Self::default())
    }

    /// Record an HTTP request.
    pub fn record_request(&self, status: u16) {
        self.requests_total.fetch_add(1, Ordering::Relaxed);
        if status >= 500 {
            self.request_errors_total.fetch_add(1, Ordering::Relaxed);
        }
    }

    /// Record a sync push batch.
    pub fn record_sync_push(&self) {
        self.sync_pushes_total.fetch_add(1, Ordering::Relaxed);
    }

    /// Record a created sale.
    pub fn record_sale(&self) {
        self.sales_total.fetch_add(1, Ordering::Relaxed);
    }

    /// Render the Prometheus exposition text.
    #[must_use]
    pub fn render(&self) -> String {
        format!(
            "# HELP managie_requests_total HTTP requests handled\n# TYPE managie_requests_total counter\nmanagie_requests_total {}\n# HELP managie_request_errors_total HTTP 5xx responses\n# TYPE managie_request_errors_total counter\nmanagie_request_errors_total {}\n# HELP managie_sync_pushes_total Sync push batches\n# TYPE managie_sync_pushes_total counter\nmanagie_sync_pushes_total {}\n# HELP managie_sales_total Sales created\n# TYPE managie_sales_total counter\nmanagie_sales_total {}\n",
            self.requests_total.load(Ordering::Relaxed),
            self.request_errors_total.load(Ordering::Relaxed),
            self.sync_pushes_total.load(Ordering::Relaxed),
            self.sales_total.load(Ordering::Relaxed),
        )
    }
}
