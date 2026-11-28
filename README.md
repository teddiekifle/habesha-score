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
