# 18 · Cost Planning

> Source of truth: Notion. Created 2026-12-20.

> Target: zero monthly cost for development, portfolio demonstrations and testing. No paid services, subscriptions, mapping APIs, SMS, domains or automatic billing without owner approval. Free-tier terms change: every limit below is re-checked on the deployment date and recorded with that date.

## Planned free services

| Need                | Service                                                         | Free-tier facts checked 2026-12-20                                                                                                               | Limitation and mitigation                                                                    |
| ------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Web app             | Vercel Hobby (one project)                                      | Hobby is for personal, non-commercial use only                                                                                                   | Fine for a portfolio demo; real commercial use needs a paid plan or a different host         |
| Backend + Socket.IO | Render free web service                                         | Spins down after 15 minutes without traffic; about 1 minute to wake; 750 free instance hours per workspace per month; filesystem lost on restart | Show a waking state, reconnect sockets, store uploads outside the instance                   |
| Database            | Supabase Free                                                   | 500 MB database per project (read-only above it); paused after a week without activity; two active free projects                                 | Small demo data, retention jobs, keep-alive by regular use, pg_dump backups                  |
| Mobile testers      | Firebase App Distribution + GitHub Releases                     | No store fee                                                                                                                                     | Testers must allow installs from unknown sources                                             |
| Maps                | OpenStreetMap tiles, Nominatim, self-hosted routing (pgRouting) | OSM tile and Nominatim usage policies (attribution, identifying User-Agent, max 1 Nominatim request per second, no heavy use)                    | Backend proxy with caching and rate limits; manual pin always available                      |
| AI                  | Gemini free tier or local Ollama + Qwen                         | Unpaid Gemini use lets Google use and human-review content                                                                                       | No personal data to Gemini free tier; local model for private data; AI off = manual fallback |
| CI                  | GitHub Actions                                                  | Free for public repositories                                                                                                                     | Keep workflows lean                                                                          |

## Not used (paid or needs approval)

SMS gateways, paid map or geocoding APIs, paid AI tiers, custom domain, Play Store developer account, Firebase Cloud Messaging (free, but needs approval as an added technology).

## Free alternatives if a limit is hit

- Backend: Koyeb or Fly.io free allowances (verify at the time), or a recorded demo with local instructions.
- Database: Neon free tier (verify PostGIS and pgRouting support).
- Domain: path routing on the free Vercel domain.

## Checks before deploying

Verify each provider's current limits and commercial-use terms, confirm no card is required (or that billing caps are off), and record the result with the date on tasks 107, 138 and 149.
