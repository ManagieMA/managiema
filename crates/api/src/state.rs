//! Shared application state and in-memory rate limiter.

use managie_config::Settings;
use managie_db::Db;
use managie_notifications::NotificationSender;
use managie_observability::Metrics;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tokio::sync::broadcast;
use uuid::Uuid;

/// Event pushed to the owner's clients over SSE (payments, ...).
#[derive(Debug, Clone)]
pub struct BusinessEvent {
    /// Tenant the event belongs to (subscribers only receive their own).
    pub business_id: Uuid,
    /// JSON payload.
    pub payload: serde_json::Value,
}

/// Simple fixed-window in-memory rate limiter (per instance).
/// With several API instances, configure a shared Valkey/edge limiter as well.
#[derive(Debug, Default)]
pub struct RateLimiter {
    windows: Mutex<HashMap<String, (Instant, u32)>>,
}

impl RateLimiter {
    /// Check and increment a counter. Returns false when the limit is exceeded.
    pub fn check(&self, key: &str, limit: u32, window_secs: u64) -> bool {
        let now = Instant::now();
        let Ok(mut map) = self.windows.lock() else {
            return true;
        };
        if map.len() > 20_000 {
            map.retain(|_, (start, _)| now.duration_since(*start).as_secs() < 300);
        }
        let entry = map.entry(key.to_string()).or_insert((now, 0));
        if now.duration_since(entry.0).as_secs() >= window_secs {
            *entry = (now, 0);
        }
        entry.1 += 1;
        entry.1 <= limit
    }
}

/// State shared by every handler.
#[derive(Clone)]
pub struct AppState {
    /// Database pool and tenant helpers.
    pub db: Db,
    /// Validated settings.
    pub settings: Settings,
    /// Metrics registry.
    pub metrics: Arc<Metrics>,
    /// In-memory rate limiter.
    pub limiter: Arc<RateLimiter>,
    /// Notification sender (capturing by default; SMTP/push adapters plug in here).
    pub notifications: Arc<dyn NotificationSender>,
    /// In-process realtime broadcast (SSE).
    pub events: broadcast::Sender<BusinessEvent>,
}

impl AppState {
    /// Build state from its parts.
    #[must_use]
    pub fn new(
        db: Db,
        settings: Settings,
        metrics: Arc<Metrics>,
        notifications: Arc<dyn NotificationSender>,
    ) -> Self {
        Self {
            db,
            settings,
            metrics,
            limiter: Arc::new(RateLimiter::default()),
            notifications,
            events: broadcast::channel(256).0,
        }
    }

    /// Publish an event to the owner's connected clients (best effort).
    pub fn publish(&self, business_id: Uuid, payload: serde_json::Value) {
        let _ = self.events.send(BusinessEvent { business_id, payload });
    }
}
