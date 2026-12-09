/**
 * This repository is a self-contained simulation of the usability study: it runs
 * with no database, no accounts and no keys.
 *
 *  - Reports are kept in memory (src/lib/services/hazards.ts) and are gone when
 *    the page is reloaded. Nothing is sent anywhere.
 *  - Whoever reports is a made-up guest (src/lib/stores/auth.svelte.ts).
 *  - The map around SUTD comes from files in static/sim-tiles (src/lib/map/basemap.ts).
 *  - Task timings are printed in the browser console instead of being saved
 *    (src/lib/usability.ts).
 *
 * In the real study the same UI saved to a Supabase database (supabase/*.sql).
 */
export const SIMULATION = true;

/** The made-up guest every report belongs to. */
export const SIM_GUEST_ID = 'simulated-guest';
