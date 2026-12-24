# Rizq Bazaar · رزق بازار

React, TypeScript and Vite frontend. The compiled Django client is in `dist/`. It sends requests to the existing same-origin `/api/` endpoints. No backend or database changes are included.

## Update your existing installation

1. Stop the app and extract the frontend ZIP into a separate directory.
2. Back up the current `frontend` directory. Put the extracted `frontend` beside the existing `backend` and `contracts`. Avoid nesting one frontend inside another. Preserve any custom local configuration. The supplied contracts are a reference copy for standalone development and tests. Keep your existing server, contracts, credentials and database.
3. For Docker Desktop, open Docker and run the original `Start-Marketplace.cmd` again. It rebuilds the web container. For the local Django version, restart the original server.
4. Open http://127.0.0.1:8000/ and use your existing sign-in. Refresh with Ctrl+F5 if you still see the old header.

Opening `dist/index.html` directly will not start Django. The separate demo ZIP works offline.

## Develop

Keep the supplied `contracts` folder next to `frontend` in a standalone extraction. In `frontend`, use Node.js 24 and run `npm ci`.

- `npm run dev` starts a browser-only sample market at http://127.0.0.1:5173/.
- `npm run live` connects the development server to Django at http://127.0.0.1:8000/.
- `npm test` runs the frontend tests.
- `npm run build` type-checks and updates the Django bundle in `dist/`. Restart the server or rebuild the web container afterwards.
- `npm run build:demo` creates `dist-demo/index.html` for local rehearsal. It uses sample users, a fixed clock and simulated approvals. For static hosting, include the notices directory and a fallback from all routes to /index.html.
- `npm run types` regenerates types after a coordinated API specification change.

## Interface

The basket and bilingual wordmark are in `src/brand/`. The theme variables are at the top of `src/app/style.css`. The same icon is embedded as the tab icon. Brand colours include mulberry #710028, coral #FF6166, apricot #FFAD52 and cream #FFE9C5. Fonts are bundled locally.

The language control switches the main decision screens and brand between English and Urdu. Some forms and record values remain in English. Listen opens text for the device screen reader. Third-party notices are in `notices/`.
