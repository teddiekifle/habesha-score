# Habesha Score | ሐበሻ ስኮር

An original Ethiopian-inspired football match centre. Responsive web application with a Node.js backend, no runtime dependencies, and a server-side football-data.org v4 adapter.

## Run locally

1. Install Node.js 22.15+ (Node 24 recommended).
2. Copy `.env.example` to `.env`.
3. Register for a token at https://www.football-data.org/client/register and set `FOOTBALL_DATA_TOKEN`.
4. Run `npm start` and open http://localhost:3000.
5. Run `npm test` for automated API checks.

## Features

- Real provider fixtures and results; one-minute automatic refresh, with live status where supplied by your subscription.
- Calendar navigation, match status filters, competition filters, team search.
- Standings, match details, available goals and lineups.
- Local favorites and persistent light/dark theme.
- Addis Ababa/East Africa Time, responsive layout and Ethiopian textile-inspired colors.
- API credentials stay server-side; bounded cache, request coalescing and provider error handling.

## Deployment

Use a Node hosting provider, set `FOOTBALL_DATA_TOKEN` as an environment secret and run `npm start`. Use Node 24. GitHub Pages alone cannot run the backend. Do not commit .env.

## Coverage / limitations

Football-data.org provides competitions according to subscription; Ethiopian Premier League coverage is not guaranteed and the free plan may have delayed scores. Detailed events and lineups may be unavailable on some plans. This application does not invent scores when live data is unavailable. Favorites are device-local rather than synchronized across accounts. No push notifications or other sports are implemented yet. Please review provider terms and attribution requirements before public/commercial deployment.

Data source: [football-data.org](https://www.football-data.org/).

## Version 2 — Match-first experience

- Compact scoreboards, seven-day date rail, live counts, mobile navigation and league directory by country.
- Dedicated match pages: summary, events, lineups, available statistics, head-to-head and standings.
- Competition pages with club list, top scorers, fixtures and standings; team profiles and squads; player profiles.
- Follow fixtures, clubs, competitions and players locally; partial Amharic navigation and persistent theme.
- Installable web app shell (HTTPS/localhost); sports data remains network-only.
- Match detail merges list and detail data to prevent older status from overwriting a newer score.
- Coverage varies by provider subscription. No fabricated events, stats or lineups. News, push notifications and account sync are not implemented.

## Version 3 — Optional provider integrations

Set these additional server secrets in Render's Environment Variables:
- `API_FOOTBALL_KEY`: API-Sports football key (enhanced match data, on demand).
- `SERPER_API_KEY`: Serper key (news headlines and external article links).
- `OPENROUTER_API_KEY`: OpenRouter key (on-demand preview generated using match facts; free model router).

Football-data.org remains the source of canonical IDs, fixtures and scores. API-Football fixtures are matched by both team names and kickoff time; ambiguous matches are rejected. Coverage and free-plan season limitations may prevent matching. The app never substitutes guessed statistics. In-memory caching and soft daily budgets (80 sports calls, 20 news requests, 25 AI requests per process) conserve usage; process restarts reset local counters and upstream quotas still apply. Do not expose API keys or commit .env. No paid models are selected. Serper credits may be limited depending on your account; monitor usage directly. News is linked, not republished in full. Verify provider permissions for displaying logos/photos before commercial use.

## Version 4 — Sports provider options
For Sportmonks, set `SPORTMONKS_API_TOKEN` in Render (not `API_FOOTBALL_KEY`). The backend uses Sportmonks when configured. A RapidAPI key can instead be set in `RAPIDAPI_FOOTBALL_KEY` (or set `API_FOOTBALL_PROVIDER=rapidapi` with the existing API-Football key). Keep all keys private.
Form is computed from actual completed matches before kickoff. Match clock displays provider-reported minutes/seconds only, refreshing the live match view every minute. No fabricated elapsed time or statistics.

## Startup and AI analysis improvements
Render free compute can sleep after idle time. A returning browser with the installed service worker can load the cached app shell immediately while a foreground data request wakes the backend. First-time visitors may still see Render's own startup page; eliminating cold starts requires an always-on hosting plan or separately hosted static frontend. No artificial background keep-alive requests are used.
AI analysis now gathers available completed team fixtures, head-to-head and standings context before generating a structured report with the free OpenRouter router. Missing evidence is explicitly acknowledged. Report requests remain on-demand, cached and quota-limited.

## Ownership
© 2026 teddiekifle — Habesha Score. All rights reserved for original work. See [COPYRIGHT.md](COPYRIGHT.md). Third-party sports content remains subject to the respective owners' rights and provider terms.

## Quality assurance
Run `npm test` for deterministic functional, regression, defensive security and local performance checks. Provider requests in the automated tests are mocked; production API access and real-time data require an authorized valid subscription. Browser usability and responsive checks are tracked separately in QA.md.

### Optional live clock provider

Create a free account at https://datasportsapi.com/signup/ and add `DATASPORTS_API_KEY` to the Render service Environment Variables. This optional integration uses the documented football live board and the actual reported period start, never the scheduled kickoff. It shares one request across viewers every two minutes on demand, capped at 100 calls per UTC day (roughly 200 minutes of continuous coverage). When the quota is exhausted, the fixture is not unambiguously matched, or clock data is missing, the original provider is used. A real key and covered live fixture are needed to verify production coverage. The key is server-only.

### Highlightly football data

Set `HIGHLIGHTLY_API_KEY` in the Render service environment. The default is the direct Football API. Set `HIGHLIGHTLY_PROVIDER=all-sports` for a direct All Sports subscription, or `rapidapi` for a RapidAPI Football subscription. The adapter discovers leagues (including targeted Ethiopia, Saudi Arabia and USA queries), normalizes scores, enriches matched fixtures with lineups, statistics and events, and exposes available player ratings and profiles. Requests are shared, cached, and capped at 100 per UTC day; data coverage depends on the key and fixture. No API key is sent to browser clients.
