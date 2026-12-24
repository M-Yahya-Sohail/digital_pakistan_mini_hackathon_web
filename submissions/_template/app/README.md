# Marketplace | Django, PostgreSQL and React

This is the integrated hackathon build. Django serves the compiled React app and the REST API from the same origin. The packaged client sends real requests. The initial accounts, price history and trading scenario are fictional.

## Start on Windows

1. Extract the entire ZIP to a writable folder. Keep backend, frontend and contracts alongside each other.
2. Install Python 3.12 with the Windows Python launcher and start Docker Desktop with Linux containers and Compose v2. Internet is needed initially for Python packages and the PostgreSQL image.
3. Double-click **Start-Marketplace.cmd** or run **py -3.12 run_local.py** from PowerShell in this folder. Keep the terminal open.
4. Save the randomly generated usernames and passwords shown in the terminal on the first run. Sign in as **ayesha** at http://127.0.0.1:8000/. No Node installation is needed for this build.

On Linux or macOS, run **python3.12 run_local.py** with Docker Compose and the Python venv module installed. The launcher starts a PostgreSQL 16 container on loopback port 55432, installs dependencies in backend/.venv, applies migrations, initializes an empty demo database and starts Django on port 8000. Subsequent launches reuse the database. The first-run local.sh and local.ps1 hold private configuration. Keep them with this installation and out of version control.

Press Ctrl+C to stop Django. Run **py -3.12 run_local.py --stop** to stop the local database while preserving records. If a generated sign-in is lost, load the same environment from backend in PowerShell and set a new password.

~~~powershell
cd backend
. .\local.ps1
.\.venv\Scripts\python.exe manage.py changepassword ayesha
~~~

If Docker is unavailable and you already have a dedicated empty local PostgreSQL 16 database, set PGHOST to 127.0.0.1, PGPORT, PGDATABASE, PGUSER, PGPASSWORD, DJANGO_SECRET_KEY and DJANGO_DEMO=1 in the shell. Run **py -3.12 run_local.py --existing-postgres**. Use a database role that owns the demo schema. Keep live and test databases separate.

## Demonstrate a complete transaction

Use separate browser profiles for different accounts or sign out before changing users. Ordinary tabs in one browser share a Django session. On phones, open the account page through the greeting on Home. Use the profile icon on desktop.

1. As **ayesha**, open the mill’s group order at 95%. Choose 500 kg and confirm. Withdraw and reserve again to demonstrate the stock change. Open **Review offer and messages** and accept the price. A message alone cannot agree to the offer.
2. Use **Compare my offers** to show Rs 41,250 for pickup and Rs 41,650 for Truck B. The seller’s gross payment is Rs 42,500. Their Rs 600 freight share and Rs 250 loading cost explain the difference. The official mandi reference starts unavailable. Sample delivered sales give a median of Rs 3,350 per 40 kg.
3. Sign in as **mill**. Open Transport, choose the group order and select Truck B. Sign in as **truck_b** and confirm availability for that trip.
4. Back as **mill**, refresh the trip and choose **Review with Truck B**. Inspect all five lots and approve the revision.
5. As **ayesha**, **producer1**, **producer2**, **producer3** and **producer4**, open the order and review the slip. Approve independently with each account. Four original price agreements were seeded, but no votes were pre-cast. Each grower sees only their own slips. If another person votes while your page is open, refresh before confirming.
6. As **mill**, refresh the slip. At 6/6, confirm dispatch to record the simulated handover. This does not pay anyone.

To rehearse a cancellation before dispatch, use **truck_b** to cancel, switch to **mill** to select Truck A, then confirm as **truck_a**. Create a new review as **mill**. The previous votes do not transfer. The other accounts are **sana**, a competing seller, and **local**, the direct buyer. Direct requests use the target lot’s private negotiation and buyer pickup. Releasing a hold requires the entire held quantity.

The first sample pickup occurs nine days after initialization. The joining deadline is seven days after initialization. Restarting does not extend deadlines or reset orders. For another full rehearsal use a fresh dedicated demo database or create new slots and orders. Never reset a shared database to restart a presentation.

## Develop and test

- **backend/** contains Django source, REST views, business services, migrations, management commands and tests. See backend/README.md for the integration notes.
- **contracts/** contains the shared OpenAPI definition, fixture validator and 17 examples. Keep it available when Django starts.
- **frontend/** contains Yahya’s source, lockfile, assets and the built client. To edit React, install Node 24, run npm ci in frontend, then npm run live. Open http://127.0.0.1:5173/ with Django running. The npm run dev command explicitly selects the older browser-only mock mode. To update Django’s client run npm run build, then restart Django. Run npm test for frontend checks.
- Run **py -3.12 run_local.py --test** with Docker started to run the backend tests against a disposable test database. See backend/README.md for the additional live browser test.

## Scope

The current contract supports Grade A wheat. The public registration route is deliberately closed. User verification, public password recovery, live government feeds, regulated product sales, inspection, settlement, payment processing, dispute resolution and GPS are outside this rehearsal. Transport records a quoted arrangement and a buyer’s dispatch declaration. No external vehicle booking occurs. Keep demonstration data fictional. This package has not been deployed to a public server.
