/**
 * Narrowing a list of routes down: by tag, by length, and to ones starting near you.
 * Runs on the routes already loaded (the feed's newest 50), so it's instant.
 */
import { distance } from '#lib/geo.ts';
import { ROUTE_TAGS, type RouteTag, type SavedRoute } from '#lib/services/routes.ts';
import type { LngLat } from '#lib/types.ts';

export type LengthBand = 'any' | 'short' | 'medium' | 'long';

export const LENGTHS: { id: Exclude<LengthBand, 'any'>; label: string; min: number; max: number }[] =
	[
		{ id: 'short', label: 'Under 5 km', min: 0, max: 5_000 },
		{ id: 'medium', label: '5–15 km', min: 5_000, max: 15_000 },
		{ id: 'long', label: '15 km+', min: 15_000, max: Infinity }
	];

/** "Near me" = the route starts within this many metres of you. */
export const NEAR_M = 5_000;

export interface RouteFilter {
	/** routes with any of these tags (none = no tag filter) */
	tags: RouteTag[];
	length: LengthBand;
	nearMe: boolean;
}

export const NO_FILTER: RouteFilter = { tags: [], length: 'any', nearMe: false };

export const isFiltering = (f: RouteFilter) => f.tags.length > 0 || f.length !== 'any' || f.nearMe;

/** Where a route starts (the generated start columns, else its first point). */
function startOf(r: SavedRoute): LngLat | null {
	if (r.start_lng != null && r.start_lat != null) return [r.start_lng, r.start_lat];
	return r.coordinates[0] ?? null;
}

export function matches(r: SavedRoute, f: RouteFilter, here: LngLat | null): boolean {
	if (f.tags.length && !f.tags.some((t) => r.tags?.includes(t))) return false;
	if (f.length !== 'any') {
		const band = LENGTHS.find((l) => l.id === f.length)!;
		if (r.distance_m < band.min || r.distance_m >= band.max) return false;
	}
	if (f.nearMe) {
		const start = startOf(r);
		if (!here || !start || distance(here, start) > NEAR_M) return false;
	}
	return true;
}

/**
 * How many routes carry each tag, most common first, tags nobody used left out.
 * The feed's "what's being shared" at a glance: "Scenic 6 · Commute 3".
 */
export function tagCounts(routes: SavedRoute[]): { id: RouteTag; label: string; count: number }[] {
	return ROUTE_TAGS.map((t) => ({
		id: t.id,
		label: t.label,
		count: routes.filter((r) => r.tags?.includes(t.id)).length
	}))
		.filter((t) => t.count > 0)
		.sort((a, b) => b.count - a.count);
}
