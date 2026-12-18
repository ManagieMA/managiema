//! Business time: Africa/Casablanca day keys, display dates and timestamps.

use chrono::{DateTime, Datelike, Offset, TimeZone, Timelike, Utc};
use chrono_tz::Africa::Casablanca;

/// Business timezone identifier.
pub const BUSINESS_TIME_ZONE: &str = "Africa/Casablanca";

/// Calendar parts in Casablanca time.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CasablancaParts {
    /// Year.
    pub year: i32,
    /// Month 1..=12.
    pub month: u32,
    /// Day 1..=31.
    pub day: u32,
    /// Hour 0..=23.
    pub hour: u32,
    /// Minute.
    pub minute: u32,
    /// Second.
    pub second: u32,
}

/// Extract Casablanca calendar parts from a UTC instant.
#[must_use]
pub fn casablanca_parts(instant: DateTime<Utc>) -> CasablancaParts {
    let local = instant.with_timezone(&Casablanca);
    CasablancaParts {
        year: local.year(),
        month: local.month(),
        day: local.day(),
        hour: local.hour(),
        minute: local.minute(),
        second: local.second(),
    }
}

/// Parse an RFC 3339 timestamp (accepting offsets) into UTC.
pub fn parse_timestamp(input: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(input)
        .ok()
        .map(|dt| dt.with_timezone(&Utc))
}

/// Casablanca calendar date key as `YYYY-MM-DD`.
#[must_use]
pub fn casablanca_date_key(instant: DateTime<Utc>) -> String {
    let p = casablanca_parts(instant);
    format!("{:04}-{:02}-{:02}", p.year, p.month, p.day)
}

/// Display date as `dd/MM/yyyy` in Casablanca time.
#[must_use]
pub fn format_casablanca_date(instant: DateTime<Utc>) -> String {
    let p = casablanca_parts(instant);
    format!("{:02}/{:02}/{:04}", p.day, p.month, p.year)
}

/// Display date and time as `dd/MM/yyyy HH:MM` in Casablanca time.
#[must_use]
pub fn format_casablanca_datetime(instant: DateTime<Utc>) -> String {
    let p = casablanca_parts(instant);
    format!(
        "{:02}/{:02}/{:04} {:02}:{:02}",
        p.day, p.month, p.year, p.hour, p.minute
    )
}

/// Offset from UTC in minutes at a given instant.
#[must_use]
pub fn casablanca_offset_minutes(instant: DateTime<Utc>) -> i32 {
    let local = instant.with_timezone(&Casablanca);
    local.offset().fix().local_minus_utc() / 60
}

/// Current UTC instant.
#[must_use]
pub fn now_utc() -> DateTime<Utc> {
    Utc::now()
}

/// Start of a Casablanca calendar day (00:00:00 local), returned as UTC.
#[must_use]
pub fn start_of_casablanca_date(date: chrono::NaiveDate) -> Option<DateTime<Utc>> {
    let local_naive = date.and_hms_opt(0, 0, 0)?;
    Casablanca
        .from_local_datetime(&local_naive)
        .earliest()
        .map(|dt| dt.with_timezone(&Utc))
}

/// Start of the Casablanca day (00:00:00 local) for an instant, returned as UTC.
/// Used for daily report ranges and demo-tenant resets.
#[must_use]
pub fn start_of_casablanca_day(instant: DateTime<Utc>) -> DateTime<Utc> {
    let p = casablanca_parts(instant);
    let naive = chrono::NaiveDate::from_ymd_opt(p.year, p.month, p.day);
    match naive.and_then(start_of_casablanca_date) {
        Some(start) => start,
        None => instant,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ts(input: &str) -> DateTime<Utc> {
        parse_timestamp(input).expect("valid timestamp")
    }

    #[test]
    fn formats_dates_in_casablanca() {
        let t = ts("2026-12-16T10:48:00Z");
        assert_eq!(casablanca_date_key(t), "2026-12-16");
        assert_eq!(format_casablanca_date(t), "16/12/2026");
        assert_eq!(format_casablanca_datetime(t), "16/12/2026 11:48");
        assert_eq!(casablanca_offset_minutes(t), 60);
    }

    #[test]
    fn date_key_rolls_over_at_local_midnight() {
        // 23:30 UTC = 00:30 next day in Casablanca (UTC+1 in December).
        let t = ts("2026-12-16T23:30:00Z");
        assert_eq!(casablanca_date_key(t), "2026-12-17");
        let start = start_of_casablanca_day(t);
        assert_eq!(casablanca_date_key(start), "2026-12-17");
        assert_eq!(format_casablanca_datetime(start), "17/12/2026 00:00");
    }

    #[test]
    fn date_only_boundary_uses_casablanca_midnight() {
        let date = chrono::NaiveDate::from_ymd_opt(2026, 12, 18).expect("valid date");
        let start = start_of_casablanca_date(date).expect("start of day");
        // December: UTC+1, so local midnight is 23:00 UTC the previous day.
        assert_eq!(start.to_rfc3339(), "2026-12-17T23:00:00+00:00");
    }

    #[test]
    fn ramadan_offset_is_taken_from_tzdata() {
        // Casablanca uses UTC+0 during Ramadan (February-March 2026).
        let ramadan = ts("2026-03-01T12:00:00Z");
        let regular = ts("2026-12-01T12:00:00Z");
        let ramadan_offset = casablanca_offset_minutes(ramadan);
        let regular_offset = casablanca_offset_minutes(regular);
        assert_ne!(ramadan_offset, regular_offset);
    }
}
