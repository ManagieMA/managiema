# ADR 007 — Reuse OIDC/bearer auth, secure token storage everywhere

- Status: Accepted
- Context: Legacy worker integrated `@freebuff/auth`; rewrite needs an auth boundary without depending on that SDK in this environment.
- Decision: Use local-preview identity for loopback dev and optional static bearer token for non-browser API clients now; design for OIDC/PKCE session auth next. Store native tokens in `expo-secure-store`, web sessions in `httpOnly; Secure; SameSite` cookies; add revocation, re-auth, account deletion and export path.
- Consequences: One re-login may be required in migration; no token in AsyncStorage/localStorage; backend capabilities must be confirmed before claiming MFA/passkeys.
