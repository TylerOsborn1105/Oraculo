# Oráculo — Dona Cida (Tarot + Baralho Cigano)

A Play Store–ready Android app: an AI tarot reader with a local persona, built so that each new country is a
translation job, not a rebuild. It launches in Brazil as **Dona Cida**, and Mexico (**Doña Lupe**) is already drafted.

**What's in it**
- A Nebula-style onboarding: name, birthday, what's on your mind, relationship status, a notification opt-in, then a **free first reading** and a paywall with a 3-day trial
- A daily card with a streak, and 8am notifications in Dona Cida's voice (a different line each day)
- Ask a question with a 3-card spread, in Tarot or Baralho Cigano
- 3 special readings (Love, 12 Months, Abre-Caminhos), bought one at a time or included in Premium
- Premium subscription: monthly or yearly
- Age check (18+) inside onboarding, entertainment disclaimer, in-app data deletion (Google Play requires it), and sharing as an image card for WhatsApp, Instagram and TikTok
- Card art: the public-domain Rider-Waite-Smith deck (1909) and the original Lenormand "Game of Hope" sheet (1799)

**Stack:** Expo (React Native) · Supabase (anonymous auth, Postgres, edge functions) · Claude Haiku · RevenueCat (Google Play Billing)

---

## How it fits together

```
App (Expo)                       Supabase                          Outside services
─────────────                    ─────────                         ────────────────
src/markets/pt-BR  ← all text    functions/reading  ← draws cards → Anthropic (Claude Haiku)
src/app/*          ← screens       enforces free/premium limits  → RevenueCat (who paid?)
src/decks          ← card art    functions/delete-me
                                 tables: profiles, readings
```

Cards are drawn **on the server**, so nobody can fake a reading. The server also checks RevenueCat on every paid request.

## Adding a country (the whole point)

1. Copy `src/markets/pt-BR/` to `src/markets/<locale>/` and translate `index.ts`: persona, strings and special readings.
2. Add the localized card names to `NAMES` in `scripts/gen_deck_assets.py`, then run `npm run gen:decks`.
3. Register the market in `src/markets/index.ts` and add it to `LAUNCH_MARKETS`.
4. Add the server half to `supabase/functions/_shared/markets.ts`: the persona voice, a **local crisis hotline**, the time zone and the reading layouts.
5. In Play Console, add the store listing in that language and set local prices. The product IDs stay the same.

Mexico (`es-MX`) is already done through step 4. Have a native speaker read it, then flip it on.

---

## Launch checklist (in order)

### 1. Accounts (one-time)
| Service | Cost | Notes |
|---|---|---|
| Google Play Console | $25 USD once | A personal account works (see "12 testers" below) |
| Expo (expo.dev) | Free tier | Builds the Android app in the cloud |
| Supabase | Free tier | Database and backend |
| Anthropic Console | Pay as you go | Claude API key; readings cost a fraction of a cent each |
| RevenueCat | Free up to $2.5k/mo in revenue | Handles Google Play purchases |

### 2. Backend (Supabase)
The live project is `oraculo` (ref `csmekqfbekigmgmmpsgw`, São Paulo). Its tables and both functions are already deployed. To redeploy:
```bash
npm install -g supabase            # or: npx supabase ...
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push                    # creates the tables
supabase secrets set ANTHROPIC_API_KEY=sk-ant-... REVENUECAT_SECRET_KEY=sk_...
supabase functions deploy reading
supabase functions deploy delete-me
```
In the Supabase dashboard, go to **Authentication → Sign In / Providers** and turn on **Anonymous sign-ins**.
Optional server settings: `FREE_QUESTIONS` (default 1), `PREMIUM_DAILY_CAP` (default 40) and `ANTHROPIC_MODEL`.

### 3. App config
The Supabase URL and publishable key are already in `src/lib/config.ts` (they're public by design). The only key left to add is RevenueCat's: set `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` (in `.env` for local work, or with `eas env:create` for builds).
Before the first upload, decide on the **package name** in `app.json` (`com.oraculoapps.cartas`). You can't change it after that.

### 4. Products (Play Console → Monetize)
| Type | Product ID | Brazil price |
|---|---|---|
| Subscription | `premium_monthly` | R$9,90 / month |
| Subscription | `premium_yearly` | R$59,90 / year |
| In-app product (consumable) | `special_amor` | R$4,90 |
| In-app product (consumable) | `special_ano` | R$4,90 |
| In-app product (consumable) | `special_caminhos` | R$4,90 |

In **RevenueCat**: create the project and add the Google Play app (it needs a service-account JSON; RevenueCat's guide walks you through it).
Then create an entitlement called `premium` and attach both subscriptions to it. Finally, create an offering called `default` with
`$rc_monthly` set to premium_monthly and `$rc_annual` set to premium_yearly. Leave the specials out of the entitlement.

### 5. Build and upload
```bash
npm install
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile production   # makes the .aab
```
Upload the `.aab` to Play Console → **Testing → Closed testing**. Purchases only work on builds installed from Play,
so testing payments happens there. For the first upload, drag the file in by hand. After that, `eas submit` can do it for you.

### 6. Store listing
The copy is ready in `docs/store-listing-pt-BR.md`, and the privacy policy is in `docs/privacidade.html`.
The privacy policy needs a public URL: put it on any free static host (Vercel works) and paste that URL into Play Console and into `links.privacy` in the market pack.

### 7. The 12-tester rule (new personal accounts)
Your closed test needs **12+ people opted in for 14 days in a row** before you can apply for production. Recruit 20, because a few always drop out.
They need an Android phone and a Gmail address. Add their emails to the closed-test list and send them the opt-in link.
They have to keep the app installed and open it now and then. Google checks that they actually use it.

---

## Design rules (so it doesn't look AI-built)
- Palette: paper `#F3EBDD`, ink `#211B17`, oxblood `#7E2A26`. **No purple, no gradients.**
- Type: IM Fell English for display, IM Fell English SC for labels, EB Garamond for body.
- No emoji in the UI. Use the SVG ornaments, the card art and the 1799 portrait.
- Left-aligned editorial text, hairline rules instead of boxed cards, 3px corners.

## Developing
```bash
npm install
npx expo start                        # UI work (purchases show "unavailable" in Expo Go)
EXPO_PUBLIC_FORCE_MARKET=es-MX npx expo start   # preview Mexico
npm run typecheck && npm run lint
```
RevenueCat needs a development build: `npx eas-cli build --profile development --platform android`.

Mexico (Doña Lupe) ships from a **separate** Vercel project, not by adding a domain to the Brazil one. The project name to create is `donalupe`. Set `EXPO_PUBLIC_FORCE_MARKET` to `es-MX`. Build command, output directory, and the static overlay are in [docs/markets.md](docs/markets.md).

## Before you launch: decisions to check
- **Legal:** Brazil's ECA Digital (child-safety law) has fines from Nov 2026 and enforcement from Jan 2027. It bans self-declared age checks for services likely to be used by minors. The app is 18+ with an age screen, adult-only marketing and an 18+ content rating. Have a Brazilian lawyer confirm that's enough, and plug in Google Play's age-signals API when it's available to you.
- **Safety:** the AI never predicts death, illness, pregnancy or court outcomes, and points people to CVV 188 if they mention self-harm. Test this with tricky questions before launch.
- **Art:** the Rider-Waite-Smith 1909 and Game of Hope 1799 images are public domain. Don't use modern recolourings of them.
