# vuln-watch 🛡️

Playwright-based crawler that visits framework security pages every day, finds
**new** vulnerabilities and emails them through **Gmail**. Runs on **GitHub Actions**
with caching (npm, Playwright browsers, and the "already seen" state).

## What it crawls (src/sources.js)
- Node.js, WordPress, Django, Rails, Drupal (RSS/Atom feeds)
- Spring Security, Symfony, Apache Struts (HTML pages)
- CISA Known Exploited Vulnerabilities (actively exploited)
- GitHub Security Advisories for React, Next.js, Angular, Vue, Nuxt, Svelte, Express,
  Fastify, NestJS, Flask, FastAPI, DRF, Laravel, Symfony, Spring, ASP.NET Core, Rails, Gin, Fiber ...

## Setup
1. Enable 2-Step Verification for the Gmail account, then create a [Google App Password](https://support.google.com/accounts/answer/185833).
2. Push this project to a GitHub repo, then add **Settings -> Secrets and variables -> Actions**:
   - `GMAIL_USER` — the Gmail account that sends notifications
   - `GMAIL_APP_PASSWORD` — the account's App Password
   - `GMAIL_TO` — recipient address (optional; defaults to `GMAIL_USER`)
3. Go to **Actions -> Daily vulnerability scan -> Run workflow** (try with *dry run* first).
   After that it runs automatically every day at 03:00 UTC (edit the cron in
   `.github/workflows/daily-scan.yml`).

## Run locally
```bash
npm install
npx playwright install chromium
export GMAIL_USER=... GMAIL_APP_PASSWORD=... GMAIL_TO=...
npm run scan:dry            # print only
npm run test:email          # check Gmail works
npm run scan                # real run
```
Env options: `LOOKBACK_HOURS` (default 48), `CONCURRENCY` (3), `NOTIFY_ERRORS` (true),
`ONLY_SOURCES="Django,Node.js"`.

## How "new" is decided
An item is alerted when it was **not seen before** and either its publish date is
within `LOOKBACK_HOURS`, or it has no date and that source was already baselined.
The first run for a source only records what exists (no spam).

## Caching
| What | How |
|---|---|
| npm packages | `actions/setup-node` `cache: npm` |
| Chromium browser | `actions/cache` keyed by Playwright version |
| Seen-state (`.state/seen.json`) | `actions/cache/restore` + `save` with `restore-keys` (new key every run, newest restored) |

Notes: GitHub deletes caches unused for 7 days (daily runs keep it alive) and
disables scheduled workflows in public repos after 60 days without repo activity.
If state is ever lost, the lookback window prevents a flood of old alerts.

## Adding a site
- Has RSS? -> `{ name, type: "feed", url }`
- HTML list of advisories? -> `{ name, type: "links", url, linkPattern: /regex-for-advisory-urls/ }`
- GitHub project? -> add `"owner/repo"` to `githubRepos`.
