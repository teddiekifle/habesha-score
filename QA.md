# Habesha Score QA record
**30 November 2026** — ownership and reliability pass.

## Verified locally

| Test area | Coverage / outcome |
|---|---|
| Functional | Fixture dates and filters, match details, competition directory, standings, form, team/player routes, H2H, news, AI reports and secondary-provider finished fixtures tested with mock provider responses. |
| Regression | Match status reconciliation, overdue fixtures, live minute interpolation, repeated timer snapshots, 90-to-85 regression, blank AI responses, factual standings and report evidence. |
| Defensive security | API tokens are server-side, sensitive server/config files are not served, method and date validation, standard security headers, content-type restrictions, rate limiting and upstream error handling. These tests verify defensive controls; they do not constitute a penetration test. |
| Performance | 25 concurrent identical requests resulted in one upstream request; 20 cached local reads had a p95 of 2.7 ms in one run. Production latency depends on hosting, network and providers. |
| Resilience | Unavailable secondary provider preserves primary feed; malformed upstream response produces a generic error; free-server startup shell identified separately. |
| Accessibility/UX | Static semantic HTML, labeled interactive controls, mobile and desktop navigation and unique IDs checked. Visual, keyboard and screen-reader testing remains necessary. |
| Dependencies | No runtime package dependencies; local offline npm audit reported zero vulnerabilities. Offline audit is not a substitute for a current online security audit. |
| Copyright | Original project ownership notice in public footer and repository. Third-party rights are acknowledged. |

## Release checks requiring production access

- Verify latest Render deployment, cold-start and service-worker upgrade in a real browser.
- Check mobile viewport, keyboard focus order, contrast, screen-reader announcements and all navigation workflows.
- Test actual Sportmonks/API-Football coverage; subscription access is required for real match statistics and additional leagues.
- Verify OpenRouter and Serper with available quotas. Never expose API tokens to the client.
- Run production load tests only with appropriate hosting-provider authorization and realistic load limits.
- Re-run the automated test suite on each change.

No finite suite proves a system has no bugs or vulnerabilities.

## Additional defensive hardening
- Bounded provider response reads (8 MiB general, 1 MiB AI), type checks and rejection of unexpected response shapes.
- Outbound provider requests disallow redirects; credentials remain scoped to configured provider endpoints.
- Per-process global provider call budgets, bounded in-flight requests, expensive endpoint concurrency limiting, and per-client rate limits.
- Cross-site browser API requests rejected; generic responses for unexpected upstream exceptions.
- Test suite exercises these defensive controls using local mock providers. The limits are intentionally conservative for free-tier services and can return a temporary 429 during demand spikes. Render restarts reset in-memory limits; this is not distributed DDoS protection.

## Expanded QA audit — 30 November 2026

### Evidence and results

| Area | Result |
|---|---|
| Automated backend/unit/regression | 58/58 passed; syntax validation passed. Includes status and clock regression, provider quotas/errors, form, fixture chronology, team profiles, AI fallback, standings, security controls and accessibility markup/palette. |
| Production Chrome smoke | Homepage loaded with ten fixtures; Finished showed four FT rows, Upcoming showed six scheduled rows; searching for Lecce narrowed to one fixture, following it appeared in Following, and removing it restored the test state. This was a real browser against the deployed app. |
| Production request samples | HTTP 200 for document, app.js and API status; total time 7.06 s / 8.38 s / 8.46 s respectively from this test environment, including network/proxy latency. TLS certificate verification succeeded. These are request observations, not Core Web Vitals. |
| Secondary services | Live configuration reports the primary feed, Sportmonks, news and AI configured. Configuration does not establish subscription coverage, response correctness, or remaining quota. |
| Responsive | Source review found navigation disappeared at 621–650px. Unified mobile/tablet breakpoint, constrained layout at narrow widths and added automated viewport regression checks. Actual seven-viewport browser regression is pending in CI because browser binaries were unavailable locally. |
| Accessibility | Found low-contrast status/chip colors, invisible search focus and missing navigation/selection state. Corrected those, added keyboard bypass, status semantics, labeled active state, table column scope, reduced-motion handling, and larger targets. Eight declared color pairs now pass a deterministic 4.5:1 contrast calculation. Not a full WCAG 2.2 AA audit. |
| Usability | Expert walkthrough of homepage, filters, search and following passed. Test-only favorite removed. Moderated testing and A/B experimentation have not been performed. |
| Dependencies | Local npm offline audit completed with zero reported vulnerabilities; no runtime package dependencies. Online CI audit still needed for up-to-date evidence. |

### Local controlled load test (synthetic provider, loopback only)

| Requests concurrently | HTTP 200 | Expected HTTP 429 | Unexpected errors | Upstream calls | p95 (ms) |
|---:|---:|---:|---:|---:|---:|
| 25 | 25 | 0 | 0 | 1 | 94.9 |
| 100 | 100 | 0 | 0 | 1 | 175.6 |
| 250 | 180 | 70 | 0 | 1 | 184.6 |

The 429 responses are intentional protection of the shared provider quota; 250 requests arriving from one test client do **not** demonstrate capacity for 250 simultaneous production users. Cached sequential local API p95 was 1.1 ms in the unit-test run. Do not infer real-world latency from synthetic data.

### Defensive review against OWASP Top 10:2025

- Access control: public read-only score data by design; explicit allowlisted routes and assets, no administrative/account endpoints in this version. Provider credentials stay server-side. Registration, login, passwords, session cookies, checkout, payments and SQL/database-specific tests are not applicable; no such features exist.
- Misconfiguration/cryptographic controls: HTTPS certificate validation observed on production; checked restrictive CSP, frame denial, no-sniff, referrer and permissions policy; added strict transport security response policy. No claim about encryption at rest or hosting-provider configuration beyond observable evidence.
- Injection prevention: source review of native DOM text rendering, validated route identifiers, server-side input validation, fixed upstream destinations and external news URL restrictions. No offensive exploitation or attack simulation was performed.
- Supply chain: no runtime npm dependencies; offline audit zero reported vulnerabilities; GitHub Actions includes online audit and pinned test-only Playwright version.
- Resilience: response size/type bounds, timeout/error redaction, coalesced requests, rate limits, graceful upstream failure. Distributed abuse protection, security alerting, hosting configuration, threat model and independent security review remain outstanding. No security certification or claim of invulnerability.

### Repeatable QA

- `npm run check && npm test` — unit, API and regression tests.
- `node qa/load.mjs` — controlled local load, never production.
- `npm install --no-save --package-lock=false playwright@1.62.1` and `npx playwright install --with-deps chromium firefox webkit`, then run `QA_BROWSER=chromium node qa/browser.mjs` (repeat for firefox/webkit). Browser CI matrix added for those three engines; desktop Chrome and Edge are Chromium-based but dedicated product/device testing is still required, as is actual Safari.
- Browser suite uses synthetic API responses, exercises UI flows and seven viewport sizes; records diagnostic lab vitals when available. Local browser installation was blocked by the environment (403 on official download), so this suite has been syntax-checked but not executed here. Do not report a green browser matrix until results are available.
- Field CWV targets (LCP ≤2.5s, INP ≤200ms, CLS ≤0.1) require actual browser performance measurements and representative real-user data. No field dataset available. Production heavy load was intentionally not performed against Render/shared providers. Full accessibility certification needs manual assistive-technology, keyboard, zoom and real-device testing; full usability validation needs real participants.

References: https://top10.owasp.org/2025/en/ · https://www.w3.org/TR/WCAG22/ · https://web.dev/articles/vitals

### Live chance indicator — provider-driven (30 November 2026)

The original Habesha gold glow is based on a newly observed increase in explicitly reported Sportmonks big-chance-created or dangerous-attack counters. These are reported event indicators, not predictions of goals. Missing initial data is not treated as zero, the fixture and score must reconcile, and the indicator expires after 20 seconds. One shared in-play feed is polled at most once per 30 seconds while a live fixture is viewed, subject to existing provider request and subscription limits. Seven deterministic unit/integration tests passed; visual browser checks are included in the CI suite.

### Standings regression and match player ratings
- Corrected the table renderer's accidental translation-function shadowing. Added real-renderer unit coverage for English and Amharic standings, squad and scorer tables.
- Live Chrome smoke: verified 20-team Premier League table in both languages, 20 top scorers, 25 Arsenal squad players, player profile, 18 club fixtures, embedded match standings, six match statistics, and 22 lineup players.
- Fixed scoreboard-only loading messages on direct competition/club routes.
- Ratings come from the provider's actual match rating fields. Live first-half ratings are provisional; a halftime snapshot is retained only when the provider confirms halftime. Full-time ratings are separately retained when the provider confirms the final phase. Snapshots are held in process and on the browser that obtained them; older first-half ratings that were never recorded, or provider-restricted ratings, cannot be reconstructed.
