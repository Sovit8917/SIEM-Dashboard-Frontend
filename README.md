# SOC Command Center: web console

Next.js 14 + Tailwind + Recharts. Every chart reads from the backend API (PostgreSQL); nothing is hardcoded.

## Run
```bash
cp .env.example .env.local     # NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
npm install
npm run dev                    # http://localhost:3000
```
Add the console origin to `CORS_ORIGINS` on the API (for example `http://localhost:3000`).

## Production
```bash
docker build --build-arg NEXT_PUBLIC_API_URL=https://soc.example.com/api/v1 -t soc-web .
docker run -p 3000:3000 soc-web
```
or `docker compose -f docker-compose.fullstack.yml up -d --build` from the backend project (frontend expected at `../soc-command-center-frontend`).
`NEXT_PUBLIC_API_URL` is compiled into the bundle, so rebuild when it changes. Serve over HTTPS behind a reverse proxy
that forwards `/api` and `/socket.io` to the API. Security headers and a CSP are set in `next.config.mjs`;
the CSP `connect-src` is derived from `NEXT_PUBLIC_API_URL`.

## Pages and permissions
| Page | Permission |
| --- | --- |
| Dashboard, Live Monitor, Threat Map, Analytics, MITRE ATT&CK | `analytics:read` / `alerts:read` |
| Alerts, SIEM Logs, Incidents, Threat Intel, IP Reputation | existing permissions |
| Assets | `assets:read` |
| Reports | `reports:read` (ANALYST+) |
| Log Sources | `sources:read` (manage: `sources:write`) |
| Audit Log | `audit:read` |
| Users & Roles | `users:read` (manage: `users:write`) |

The UI hides what a role cannot use; the API enforces it.
Charts drill down: clicking a severity slice, rule bar, IP, event type or user opens the matching Alerts, Logs or IP Reputation view.

## Threat map and geolocation
The **Threat Map** (`/threat-map`, also embedded on the Dashboard and Live Monitor) draws real Natural Earth land geometry (bundled, no external tiles, so the CSP is unchanged) and places your own source IPs using the backend's cached IP geolocation (`GET /analytics/geo-map`).
- Marker size = event volume, colour = worst severity seen for that IP, ping = active in the last 5 minutes. Scroll to zoom, drag to pan, click a marker for details and pivots (IP reputation, logs, alerts).
- Private/internal addresses are counted but never drawn; if every source IP is private the page says so instead of inventing locations.
- Origin→target lines only appear if the backend has `ORG_LOCATION_LAT/LON` configured.
- `Ctrl/⌘ + K` opens a command palette (jump to a page, investigate an IP, search logs).
- MITRE ATT&CK shows rule coverage from `GET /analytics/detection-coverage` (dashed cells = a rule exists but has not fired in the window).

## Release 2 additions
- **Threat map** now has layers: country heatmap (choropleth, metric and direction selectable: events, failed logins, high/critical, blocked, alerts, distinct IPs; "From" or "To"), source markers, destination markers (squares), and animated source→destination connections. Click a country to filter the located-IP table; click a destination for pivots. Country polygons are bundled (`src/lib/countryPaths.ts`, Natural Earth 110m via world-atlas, public domain), so there are still no external tiles. Very small states are not in the 110m geometry; they still appear in the ranked list and as point markers.
- **Analytics** has three tabs: Security (unchanged), **Ingestion & EPS** (current/average/p95/busiest-second EPS, ingest lag, per-source and per-type breakdown, zoomable chart, minute-by-minute rhythm grid) and **Geography** (sortable country table with a linked heatmap).
- **System Health** (`/system`, permission `analytics:read`): overall status, 10 health checks, live CPU / memory / event-loop / database / throughput charts fed by websocket `system:sample`, database size and tables, pipeline, log source and integration status. Counters are measured by the API process and reset when it restarts.
- SIEM Logs gained a Destination IP filter.

Requires the Release 2 backend (`/system/*`, `/analytics/geo-flows`, extended `/analytics/eps` and `/analytics/geo`). Older panels degrade to empty states if an endpoint is missing; no new environment variables.
