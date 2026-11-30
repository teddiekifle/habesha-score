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
