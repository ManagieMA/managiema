//! Authentication primitives: argon2id password hashing, opaque 256-bit tokens
//! stored hashed server-side, and PIN hashing.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

use argon2::Argon2;
use argon2::password_hash::phc::PasswordHash;
use argon2::password_hash::{PasswordHasher, PasswordVerifier};
use base64::Engine;
use sha2::{Digest, Sha256};
use thiserror::Error;

/// Authentication errors.
#[derive(Debug, Error)]
pub enum AuthError {
    /// Hashing failed.
    #[error("hashing failed")]
    Hashing,
    /// The provided token is malformed.
    #[error("malformed token")]
    MalformedToken,
}

/// Hash a password or PIN with argon2id and a random salt.
pub fn hash_secret(secret: &str) -> Result<String, AuthError> {
    Argon2::default()
        .hash_password(secret.as_bytes())
        .map(|hash| hash.to_string())
        .map_err(|_| AuthError::Hashing)
}

/// Verify a password or PIN against a PHC hash. Returns false on malformed hashes.
#[must_use]
pub fn verify_secret(secret: &str, hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(secret.as_bytes(), &parsed)
        .is_ok()
}

/// Generate an opaque 256-bit token, base64url encoded (43 chars).
pub fn generate_token() -> Result<String, AuthError> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|_| AuthError::Hashing)?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes))
}

/// Generate an opaque pay-link token from CSPRNG bytes, base62 encoded.
/// 16 bytes (128 bits) -> 22 characters. Used for public pay links.
pub fn generate_base62_token(bytes: usize) -> Result<String, AuthError> {
    if bytes == 0 || bytes > 64 {
        return Err(AuthError::Hashing);
    }
    const ALPHABET: &[u8; 62] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    let mut raw = vec![0u8; bytes];
    getrandom::fill(&mut raw).map_err(|_| AuthError::Hashing)?;
    // Base conversion of the big-endian integer to base62 (long division).
    let mut digits: Vec<u8> = Vec::with_capacity(bytes * 2);
    let mut number = raw;
    loop {
        if number.iter().all(|b| *b == 0) {
            break;
        }
        let mut remainder: u32 = 0;
        for byte in number.iter_mut() {
            let acc = (remainder << 8) | u32::from(*byte);
            *byte = (acc / 62) as u8;
            remainder = acc % 62;
        }
        digits.push(remainder as u8);
    }
    if digits.is_empty() {
        digits.push(0);
    }
    // Left-pad to the maximum length for these bytes (ceil(bytes * 8 / log2(62))).
    let max_len = ((bytes * 8) as f64 / 62f64.log2()).ceil() as usize;
    while digits.len() < max_len {
        digits.push(0);
    }
    let out: String = digits.iter().rev().map(|d| ALPHABET[*d as usize] as char).collect();
    Ok(out)
}

/// Hash a token (SHA-256 hex) for storage. Opaque random tokens need no salt.
#[must_use]
pub fn hash_token(token: &str) -> String {
    let digest = Sha256::digest(token.as_bytes());
    let mut out = String::with_capacity(64);
    for byte in digest {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

/// Constant-time comparison for short strings (token hashes).
#[must_use]
pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Serialize JSON to a string (small helper for request hashing).
#[must_use]
pub fn sha256_hex(data: &str) -> String {
    let digest = Sha256::digest(data.as_bytes());
    let mut out = String::with_capacity(64);
    for byte in digest {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hashes_and_verifies_passwords() {
        let hash = hash_secret("correct horse battery staple").unwrap();
        assert!(verify_secret("correct horse battery staple", &hash));
        assert!(!verify_secret("wrong", &hash));
        assert!(!verify_secret("anything", "not-a-hash"));
    }

    #[test]
    fn tokens_are_random_and_hashable() {
        let a = generate_token().unwrap();
        let b = generate_token().unwrap();
        assert_ne!(a, b);
        assert_eq!(a.len(), 43);
        assert_eq!(hash_token(&a).len(), 64);
        assert!(constant_time_eq(a.as_bytes(), a.as_bytes()));
        assert!(!constant_time_eq(a.as_bytes(), b.as_bytes()));
    }
}
