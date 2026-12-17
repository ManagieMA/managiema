//! Provider-agnostic notification interfaces (email, push) with capturing test doubles.

// Provider-agnostic notification interfaces.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

/// Outgoing email message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EmailMessage {
    /// Recipient address.
    pub to: String,
    /// Subject line.
    pub subject: String,
    /// Plain-text body.
    pub body: String,
}

/// Outgoing push notification (provider-agnostic; Expo adapter can be added later).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PushMessage {
    /// Device push token.
    pub token: String,
    /// Title.
    pub title: String,
    /// Body.
    pub body: String,
}

/// Channel used to deliver notifications.
pub trait NotificationSender: Send + Sync {
    /// Send an email.
    fn send_email(&self, message: &EmailMessage) -> Result<(), String>;
    /// Send a push notification.
    fn send_push(&self, message: &PushMessage) -> Result<(), String>;
}

/// Development/log sender: records messages in memory instead of sending.
#[derive(Default)]
pub struct CapturingSender {
    emails: std::sync::Mutex<Vec<EmailMessage>>,
    pushes: std::sync::Mutex<Vec<PushMessage>>,
}

impl CapturingSender {
    /// Create an empty sender.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Emails captured so far.
    #[must_use]
    pub fn emails(&self) -> Vec<EmailMessage> {
        self.emails.lock().map(|v| v.clone()).unwrap_or_default()
    }

    /// Pushes captured so far.
    #[must_use]
    pub fn pushes(&self) -> Vec<PushMessage> {
        self.pushes.lock().map(|v| v.clone()).unwrap_or_default()
    }
}

impl NotificationSender for CapturingSender {
    fn send_email(&self, message: &EmailMessage) -> Result<(), String> {
        tracing::info!(to = %message.to, subject = %message.subject, "email captured (no provider configured)");
        if let Ok(mut emails) = self.emails.lock() {
            emails.push(message.clone());
        }
        Ok(())
    }

    fn send_push(&self, message: &PushMessage) -> Result<(), String> {
        tracing::info!(title = %message.title, "push captured (no provider configured)");
        if let Ok(mut pushes) = self.pushes.lock() {
            pushes.push(message.clone());
        }
        Ok(())
    }
}
