# React client

See the top-level README for the integrated Django build. In this folder use Node 24 and npm ci, then npm run live to develop against Django on port 8000. Rebuild with npm run build and restart Django to serve the result. Regenerate contract types with npm run types after a coordinated schema change. The bundled production files in dist are provided for the local launcher.

npm run dev and npm run build:demo are separate, fictional, browser-only walkthroughs. They use a fixed clock and simulated votes. These commands do not call PostgreSQL. The integrated app at port 8000 uses real sessions and independent votes. The Listen button opens read-along text for a device screen reader. Urdu is available for the main decision screens. Some form text remains English.
