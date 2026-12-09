# WheelFindAWay

A mobile-first cycling app for Singapore: plan and follow bike routes, record rides, find bike
parking, warn other riders about hazards, and share routes with friends.

SvelteKit + TypeScript, MapLibre maps, Supabase (accounts + database), deployed on Vercel.
Live: **https://wheel-find-a-way.vercel.app**

## Features

| Area          | What it does                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| Accounts      | Sign up, log in, forgot/reset password, profile photo, change username, delete account and data                    |
| Home Feed     | Routes shared by the community — **Everyone / Following** — with ratings, comments, bookmark and share             |
| Navigate      | Search any place (OneMap), recent places, popular spots, up to 3 route choices, turn-by-turn with live GPS         |
| Route options | Navigation settings: show bike parking at the destination, **avoid roads** (ranks routes by least riding on roads) |
| Follow Route  | Find shared routes nearby, saved or recent, see them on the map, and ride one with turn-by-turn                    |
| Ride & Record | Records your ride (time, distance, trail), saves it, adds to your km                                               |
| Route Planner | Plan multi-stop routes (A → B → C…) and save them                                                                  |
| Hazards       | Report hazards on the map; riders passing by confirm "still there?"; routes warn how many hazards they pass        |
| Bike parking  | LTA DataMall bicycle parking near your destination, tap to reroute there                                           |
| Social        | Follow people, friends (mutual follows), other people's profiles, reviews and star ratings, notifications          |
| Saved routes  | Community (bookmarked), Recorded and Planned tabs                                                                  |

## Quick start

```bash
pnpm install
cp .env.example .env   # then fill it in (see below)
pnpm dev
```

Open http://localhost:5173. On a laptop the app shows inside a phone frame; on a phone it fills the screen.
Without any keys it still runs: routes, parking and the map fall back to demo data, and accounts are off.

## Setup

### 1. Environment variables (`.env` locally, Vercel → Settings → Environment Variables when deployed)

| Variable                     | What for                                                   | Where to get it                       |
| ---------------------------- | ---------------------------------------------------------- | ------------------------------------- |
| `PUBLIC_SUPABASE_URL`        | Accounts + database                                        | Supabase → Project Settings → API     |
| `PUBLIC_SUPABASE_ANON_KEY`   | Accounts + database (the public/publishable key)           | Supabase → Project Settings → API     |
| `ONEMAP_EMAIL` / `_PASSWORD` | Singapore cycling routes (token renews itself)             | Free account at onemap.gov.sg/apidocs |
| `ONEMAP_TOKEN`               | Optional fallback token (expires after ~3 days)            | OneMap account page                   |
| `ORS_API_KEY`                | Alternative routes + "how much is on roads"                | Free key at openrouteservice.org      |
| `LTA_ACCOUNT_KEY`            | Bicycle parking                                            | Request at datamall.lta.gov.sg        |
| `VITE_PMTILES_URL`           | Singapore map tiles (without it the map shows a demo city) | Your PMTiles file URL                 |

`PUBLIC_*` and `VITE_*` values are built into the app, so **redeploy after changing them**.
Never put the Supabase `service_role` key or database password in the app.

### 2. Database (Supabase)

In the Supabase dashboard → **SQL Editor**, run each file in `supabase/` **once, in this order**:

`schema.sql` → `02_routes.sql` → `03_follows.sql` → `04_hazards.sql` → `05_hazard_rule.sql` →
`06_route_start.sql` → `07_reviews.sql` → `08_places.sql` → `09_avatars.sql` →
`10_launch_fixes.sql` → `11_notifications.sql` → `12_route_details.sql` → `13_hazard_photos.sql` → `14_png_jpg_only.sql` → `15_share_audience.sql` → `16_route_tags.sql` → `17_hazard_clearing.sql`

Every table has row-level security: people can only change their own data, and private things
(unshared routes, visit history) are only visible to their owner.

### 3. Supabase settings

- **Authentication → URL Configuration:** Site URL = your Vercel URL; Redirect URLs include
  `https://<your-app>.vercel.app/**` and `http://localhost:5173/**` (sign-up confirmation and
  password-reset links need these).
- The built-in email service only sends a few emails an hour. For real use, add your own SMTP
  under Authentication → Emails.

## Testing on your phone

GPS only works on **HTTPS** pages, so test on the Vercel URL (or a PR's preview URL), not
`http://192.168…` from `pnpm dev --host`. If location is blocked or off, the map says why.

- Ride & Record switches to a demo ride if GPS is blocked; demo rides are never saved.
- To test navigation from a desk, set `SIMULATE = true` in `src/routes/map/navigate/+page.svelte`
  (replays the route as fake GPS). Set it back before committing.
- On iPhone, Share → _Add to Home Screen_ installs it with the app icon.

## Project structure

```
src/
├── routes/
│   ├── +page.svelte              # Home Feed
│   ├── login, signup, forgot, reset-password
│   ├── map/                      # shared map layout + Navigate, Follow Route, Ride & Record,
│   │                             # Route Planner (plan/), route details (routes/[id])
│   ├── profile/                  # profile + saved, friends, hazards, reviews, settings
│   ├── people/[id]/              # someone else's profile
│   ├── notifications/
│   └── api/                      # server-side proxies that keep API keys secret:
│                                 # route (OneMap/ORS), search (OneMap), bike-parking (LTA)
└── lib/
    ├── components/               # header, tab bar, cards, lists, stars, avatar…
    ├── map/                      # MapView (MapLibre), report sheet, markers, map styles
    ├── services/                 # talking to Supabase and our API (routes, follows, hazards…)
    ├── stores/                   # app-wide state: auth, GPS location, map, settings, toasts
    ├── styles/tokens.css         # ← all colours, type and spacing
    └── geo.ts, types.ts
supabase/                         # database setup, run in order (see above)
docs/                             # design decisions
```

## Contributing (Vercel deploys)

The Vercel project is on the Hobby plan with a private repo, so **only commits by the project
owner deploy**. Open a pull request, and have the owner merge it with **"Create a merge commit"**
(not squash), so the merge commit is theirs and `main` deploys.

## Scripts

|                               |                   |
| ----------------------------- | ----------------- |
| `pnpm dev`                    | dev server        |
| `pnpm check`                  | type-check        |
| `pnpm lint` / `pnpm format`   | Prettier + ESLint |
| `pnpm build` / `pnpm preview` | production build  |
