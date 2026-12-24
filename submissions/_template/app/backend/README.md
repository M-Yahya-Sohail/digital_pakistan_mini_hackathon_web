# Django integration notes

Read the top-level README for the local launch and market walkthrough. The frontend build is served at / and /api/ routes have priority. In demo mode only, the original limited HTML reservation form is available under /legacy/. Its price examples are static.

## Service map

| Module | Responsibility |
|---|---|
| market/api/urls.py and serializers.py | Route declarations, accepted fields, UUIDs, date/time and integer constraints from the sibling contracts directory |
| market/api/views.py | Session and CSRF, rate throttles, JSON failures, command dispatch and private response headers |
| market/api/reads.py | Role and participant scoping, snapshot reads, pagination and market evidence |
| market/services/core.py | Actor and UUID request receipts, denial rollback, version checks, common locks |
| market/services/reservations.py | Stock holds, full withdrawal and expiry for all order modes |
| market/services/trade.py | Lot and demand records, thread sequencing, offer history and atomic direct acceptance |
| market/services/logistics.py | Quotes, comparisons, frozen manifests, votes, dispatch and late incident recording |
| market/services/pricing.py | Integer-paisa gross and net, residual allocation, eligible median and fare limit |

The default database engine is PostgreSQL. The partial unique constraints and row locks are part of the design. Keep the original 0001 migration. Migration 0002 adds trading records, and 0003 backfills pickup slot IDs. For an existing original starter database, take a backup and use its original local credentials, port and Compose project. Install requirements, run manage.py migrate, then manage.py provision_demo only on an unexpired original local seed. Existing passwords are preserved. The independent new launcher uses Compose project spi_market_demo.

## Commands

Load the appropriate local environment in backend first. For a launcher-created installation in PowerShell use the following commands while PostgreSQL is running.

~~~powershell
. .\local.ps1
$py = ".\.venv\Scripts\python.exe"
& $py -m pip install -r requirements-test.txt
& $py manage.py makemigrations --check --dry-run
& $py manage.py test
& $py ..\contracts\check.py
& $py manage.py expire_orders
~~~

A separately provisioned test role must be able to create a disposable database. The optional live test starts Django on a temporary port, generates separate user sessions, runs the real bundled client and records no reusable credentials.

~~~powershell
& $py -m pip install playwright==1.62.0
& $py -m playwright install chromium
& $py manage.py test market.browser_check
~~~

Use manage.py expire_orders periodically for abandoned stock. The local launcher runs it on startup. The command releases expired OPEN, FULL and pending REVIEW inventory and can expire a review whose quote has lapsed. It never releases READY or dispatched stock. A confirmed shipment with an expired commitment requires manual review.

## Rates

The server exposes the latest reviewed observation with its source, original unit and date. No government rates are fetched automatically. The operator can publish an observation after checking a real source. Configure RATE_HOSTS as comma-separated exact source hostnames and use an active staff reviewer. Run manage.py review_rate --help for required fields. Each approved correction creates a revision. Input amounts are expressed in PKR, and the command also reports the 40 kg equivalent in paisa. The reference view retains its original unit.

The local median counts only matching, confirmed, undisputed, unreversed closed sale records in the previous seven days, one per pledge. It requires at least three. Production settlement ingestion has not been implemented. Orders, messages, offers and dispatches never generate a completed sale by themselves.

## Deployment boundary

Use a separate database, private credentials and a verified database certificate. Configure DJANGO_SETTINGS_MODULE=config.production, DJANGO_SECRET_KEY, MARKET_HOST (hostname only), PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE and PGSSLROOTCERT. This settings module disables demo seeding, enables secure cookies and HTTPS redirects and requires verified PostgreSQL TLS. Use TRUST_TLS_PROXY=1 only behind a controlled reverse proxy that replaces the forwarded protocol header. Configure HSTS_SECONDS only after verifying HTTPS. HSTS subdomains and preload are intentionally left to the domain owner.

Build the live React client before startup, install backend requirements, run migrations, check --deploy and serve config.wsgi:application with Gunicorn on a private interface behind HTTPS. Keep the sibling contracts and frontend/dist directories. The public operator must provision verified users, a unique public Profile alias and the corresponding Django groups seller, buyer or carrier, plus approved Hub slots. Staff status alone grants no trading role. Schedule expiry, configure shared throttling across processes, monitoring, backups and a restore exercise before a public pilot. Dispatch is a recorded user declaration. A physical handover verification system remains pilot work.
