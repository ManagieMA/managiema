# Launch Checklist

## Local gates (done)
- [x] `bun run check` passed (15 steps).
- [x] `cargo test --workspace` passed.
- [x] Desktop shell tests 26/26 passed.
- [x] `bun run build` passed; no `PLACEHOLDER`, no secret leaks in client output.
- [x] `bun tools/api-smoke.ts` 54/54 passed.
- [x] `bun tools/e2e-web.ts` 31 pages, 0 errors, 0 overflows; screenshots saved.
- [x] `bun run doctor` passed.
- [x] Marketing routes verified on production build.
- [x] Mobile typecheck and Android Hermes export passed.
- [x] Evidence saved in `docs/ship/evidence/`.

## Required before public launch (open)
- [ ] First GitHub Actions run green on `main` (check/test/build, API smoke, web e2e, desktop matrix, Android bundle, iOS simulator job).
- [ ] Clean-clone boot verified in CI or on a fresh machine with `bun install --frozen-lockfile && bun run setup && bun run dev`.
- [ ] Production env values set (`DEMO_MODE=false`, strong `JWT_SECRET`, real `DATABASE_URL`, public URLs) via `config/env.manifest.json`.
- [ ] Database backup and restore procedure tested on production-like data.
- [ ] Mobile signed builds produced with EAS; tested on at least one Android device and one iPhone simulator/device.
- [ ] Store listings, privacy policy, account deletion flow tested end-to-end.
- [ ] Desktop installer built and launched on Linux, Windows and macOS; signing configured.
- [ ] Real printer (ESC/POS), WhatsApp reminder (manual open), PDF share tested on target hardware.
- [ ] Legal/accounting review of invoice mentions, TVA rates and ICE/IF/RC fields for Morocco.
- [ ] `gh` or Git host access available to watch CI and deployment.
- [ ] Rollback plan: tag previous release, keep backup bundle.

## Not blocking, planned next
- [ ] Capture 768 px and 1920 px screenshots.
- [ ] Localize `Dialog` close aria-label.
- [ ] Click CSV/JSON exports in the web audit.
- [ ] Reduce sticky POS pay bar overlap with invoice row.
