# Local verification

The integrated ZIP contains the same live React build used with Django. The test DB contained fictional users and stock. All test actions ran locally.

| Check | Observed result |
|---|---|
| Original starter on PostgreSQL 16.2 | 10 tests passed before changes |
| Final Django suite with schema validation installed | 29 tests passed, including the 10 starter cases |
| Django live server with Chromium | One additional browser test passed with eight distinct authenticated browser contexts |
| OpenAPI and example validation | 30 operation definitions and 17 example files validated. Public registration explicitly refuses new accounts |
| Migrations | Applied to a fresh cluster and a database on the original 0001 schema. No model changes pending |
| Existing PostgreSQL launcher | Started with a fresh virtual environment, returned the React deep link and JSON CSRF token |
| Local PostgreSQL dump and restore | Recovered the initial 9,500 kg held balance in a separate database. Repeated initialization preserved existing users |

The database tests include parallel requests for the last space, one lot offered into two orders, duplicate and conflicting keys, a direct trade racing a group hold, expiry racing a withdrawal, and cancellation racing dispatch. Other cases cover wrong participants, two lots from one grower, quote capacity, charge splitting, partial holds, stale decisions, replacement of approved terms and duplicate dispatch. See backend/market/tests.py and backend/market/test_api.py.

The browser test checks a 360 px seller view, a second seller with stale availability, a hold followed by withdrawal and rejoining, a formal price surviving a lower chat message, local median thresholds, the seller’s Rs 400 gain and whole-truck limit of Rs 20,000. The mill selects Truck B and the carrier confirms it. The seller receives a private slip with Rs 42,500 gross and Rs 41,650 net. The test renders the Urdu view to PDF, checks a nonparticipant cannot read the slip, obtains all six separate approvals and confirms buyer dispatch. It also checks logout and Back. See backend/market/browser_check.py.

Windows Docker Desktop and a public deployment were not exercised. Django deployment checks raise HSTS policy warnings until the domain owner configures HTTPS and decides on the policy for subdomains and preload. No live external prices, settlement, GPS or payment integrations were tested or included.

## Docker Desktop launcher

The new Compose YAML was parsed and the setup command was run twice with temporary storage to verify that keys are reused. The entry point was exercised on Linux with Python 3.12 and PostgreSQL 16. It passed migration, server health, ten-account setup, repeated initialization, account login and the 95% group-order read. Windows command execution and Docker image build and startup were not tested here.
