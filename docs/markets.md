# Markets on Vercel

Brazil and Mexico are two Vercel projects from this same repo. Brazil is unchanged when the market variable is unset.

| | Brazil | Mexico |
|---|---|---|
| Brand | Dona Cida | Doña Lupe |
| Locale | pt-BR | es-MX |
| Domain | donacida.app | donalupe.app (when you attach it) |
| Vercel project | `oraculo` (already live) | create `donalupe` |
| Market variable | do not set | `EXPO_PUBLIC_FORCE_MARKET=es-MX` |

Do not add donalupe.app to the Brazil project. The hostname map in `src/markets/index.ts` would switch the JavaScript, but the HTML shell in `public/` would still say Dona Cida.

## Mexico project (`donalupe`)

Create the project from this repo. Leave the settings that `vercel.json` already declares; do not type a different build command over them.

| Setting | Value |
|---|---|
| Framework preset | Other |
| Root directory | repository root |
| Install command | `npm install` |
| Build command | `node scripts/build-web.mjs` |
| Output directory | `dist` |
| Environment variable | `EXPO_PUBLIC_FORCE_MARKET` = `es-MX` |

Set that variable for Production, Preview, and Development. It is a build-time value. Expo inlines it into the client, so the site serves es-MX on every host, including the project's `*.vercel.app` URL.

`vercel.json` also redirects `donacida.vercel.app` (including the `/` root) to `https://donacida.app`. That rule looks at the host, so it does not fire on the Mexico project.

## What the variable changes

1. `src/markets/index.ts` returns es-MX before the hostname or the browser language. `LAUNCH_MARKETS` stays `['pt-BR']`, so a Spanish browser on donacida.app, or on any host that is not in the list, still gets Dona Cida when the variable is unset.
2. `app.config.js` sets the web name, language, description, and favicon. With the variable unset it returns the `app.json` config unchanged. A future native build for Mexico would use the same variable and pick up `markets/es-MX/brand/icon.png` and the adaptive-icon foreground. The committed `app.json` stays Dona Cida.
3. `scripts/build-web.mjs` runs `scripts/gen-significados.mjs` (Spanish card pages into `markets/es-MX/static/significados/` and the Mexico `sitemap.xml`), then copies `markets/es-MX/static/` over `public/` for that build (Spanish `index.html`, manifest, service worker, offline fallback page, icons including the padded maskable home-screen icons, portrait, `robots.txt`, `sitemap.xml`, `privacidad.html`, `terminos.html`, `creadores.html`, `terminos-creadores.html`, the `/significados` pages, `/tarot-gratis`, and the IndexNow key file). It exports the web app, then removes `dist/significado` plus the Brazil-only files the overlay does not replace (`privacidade.html`, `termos.html`, `termos-criadores.html`, `criadores.html`, `dona-cida.jpg`, `og-donacida.jpg`). Those stay in the Brazil build. The script puts `public/` back afterwards. On a host whose name contains `donalupe`, `/privacidad`, `/terminos`, `/creadores`, and `/terminos-creadores` rewrite to the `.html` files. Other hosts are unchanged. `/significados` and `/tarot-gratis` are excluded from the SPA rewrite. `/offline.html` is excluded too, so each market can serve its own offline fallback. Static icons (`icon-192.png`, `icon-512.png`, `icon-192-maskable.png`, `icon-512-maskable.png`) are excluded too, because the rewrite already skips paths that start with `icon`. The IndexNow key file is served as `text/plain` and is not part of the Brazil build.

Without the variable, the build still runs `scripts/gen-significado.mjs` and then `expo export`, which is what the Brazil project was already doing.

## Local checks

```bash
npm install
npx expo start                                    # Brazil
EXPO_PUBLIC_FORCE_MARKET=es-MX npx expo start     # Mexico UI (dev server does not apply the static overlay)
EXPO_PUBLIC_FORCE_MARKET=es-MX node scripts/build-web.mjs   # Mexico static site in dist/
node scripts/crisis-test.mjs
node scripts/pwa-install-test.mjs
node scripts/offline-fallback-test.mjs
node --experimental-strip-types scripts/sse-chunk-stream-test.mjs
npm run typecheck && npm run lint
```

## Legal pages

`privacidad.html` and `terminos.html` follow the Brazil pages (same sections and the same kind of responsible party). The operator is Doña Lupe. The contact address is the single string `LEGAL_EMAIL` in `markets/es-MX/legalContact.mjs` (`donalupe.app@gmail.com`). Creator pages use that same address, 30% for 12 months, and payout by Wise to a CLABE (SPEI), accepted by replying yes. The in-app links point at `https://donalupe.app/privacidad.html` and `https://donalupe.app/terminos.html`.

## Edge functions (not deployed)

This repo now has the es-MX server copy. Nothing here was deployed, and no migration was run. Redeploy only with an explicit yes, a diff against what is live, a backup, and the live crisis test. The functions that bundle the changed shared files:

| Function | Why a later redeploy would pick up Mexico |
|---|---|
| `reading` | es-MX persona, crisis reply, couple-reading labels, `CRISIS_RE`, and card names (`Caballero`) |
| `push` | es-MX notification copy |
| `billing` | statement descriptor `DONA LUPE` on Mexican charges (one-time: payment_intent suffix; subscriptions: three saved Stripe Products, see MX_SUB_PRODUCTS), and the currency fallback in `grant.ts` |
| `stripe-sync` | same currency fallback in `grant.ts` (BRL when the charge currency is missing and the market is not es-MX; MXN when it is es-MX and the currency is missing) |

`delete-me` does not import those files. Brazil prices, the Brazil descriptor `DONA CIDA`, and the Brazil persona are the same strings as before. Pix stays limited to BRL.
