# ADR 004 — Supabase contract fixed, RLS must be repaired

- Status: Accepted
- Context: Supabase is an external BaaS with eight business tables and a public storage bucket. Current RLS/storage policies allow anonymous full access.
- Decision: Treat the table/storage API as fixed; generate a typed zod client in `packages/api-client`; do not ship a service-role key; require owner-scoped RLS migration from `SECURITY_AUDIT.md` before production.
- Consequences: Client code can be ported without redesigning the database, but production launch is blocked until backend policies are applied by the owner.
