# Marketplace | Django, PostgreSQL and React

This is the integrated hackathon build. Django serves the compiled React app and the REST API from the same origin. The packaged client sends real requests. The initial accounts, price history and trading scenario are fictional.

## Windows quick start with Docker Desktop

1. Start Docker Desktop in Linux container mode and wait for the engine to be ready. You only need Docker Desktop with recent Compose v2. The first run downloads container images and Python packages.
2. Extract the entire ZIP into a new folder. Open **Start-Marketplace.cmd** inside it. This edition runs Python, Django and PostgreSQL in containers and serves the included React build. It does not invoke the Windows Python launcher.
3. Keep the generated demo passwords private. They appear once, when the sample users are created. Sign in as **ayesha** when http://127.0.0.1:8000/ opens. You can then close the terminal.
4. Double-click **Stop-Marketplace.cmd** to stop both services. Start them again with the same launch file. The database and keys persist in Docker volumes for project **spi_market_desktop**. This edition keeps its own demo data separate from the earlier launcher.

For a forgotten password, open PowerShell in this folder while the app is running and use the following command.

~~~powershell
docker compose exec web python /app/docker_start.py changepassword ayesha
~~~

For a manual start from the extracted project root, run these commands in order. Stop on any error. Use only fictional demo data.

~~~powershell
docker compose --profile setup run --rm --no-deps setup
docker compose up -d --build --wait db web
docker compose exec -T web python /app/docker_start.py ensure_demo
~~~

If startup fails, check Docker Desktop is running and port 8000 is free. Use **docker compose logs --tail 30 web db** to check the services. Do not share passwords or private keys.

## Optional developer mode using host Python

The original run_local.py is still included for developers with Python 3.12 installed. It uses a different database and port 8000. Stop the Docker Desktop edition before switching. 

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
- For the Docker edition, run **docker compose exec web python /app/docker_start.py test** against a disposable test database. The optional OpenAPI assertion packages are in requirements-test.txt. See backend/README.md for the additional live browser test.

## Scope

The current contract supports Grade A wheat. The public registration route is deliberately closed. User verification, public password recovery, live government feeds, regulated product sales, inspection, settlement, payment processing, dispute resolution and GPS are outside this rehearsal. Transport records a quoted arrangement and a buyer’s dispatch declaration. No external vehicle booking occurs. Keep demonstration data fictional. This package has not been deployed to a public server.
