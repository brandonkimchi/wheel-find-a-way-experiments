import { ONEMAP_EMAIL, ONEMAP_PASSWORD, ONEMAP_TOKEN, ORS_API_KEY } from '$app/env/private';
import { PRESET_DESTINATIONS } from '#lib/mocks/places.ts';
import { getOneMapToken, hasOneMapCredentials } from '#lib/server/onemapAuth.ts';
import { oneMapSearch } from '#lib/server/onemapSearch.ts';
import { peliasSearch } from '#lib/server/peliasSearch.ts';
import type { LngLat, Place } from '#lib/types.ts';
import type { RequestHandler } from './$types';

/**
 * GET /api/search?q=8 somapah road&near=103.96,1.34  →  Place[]
 *
 * Tried in order, first one with answers wins:
 *   1. OneMap: Singapore's own map, best for buildings, blocks and postal codes. It needs
 *      the OneMap account (it refuses searches without a token).
 *   2. OpenRouteService's address search, with the routing key: addresses, streets and
 *      places, though not postal codes. Keeps search working while OneMap is down or
 *      its login is broken.
 *   3. The preset destinations, so the app never shows nothing at all.
 * `near` (the rider's position) ranks nearby matches first in step 2.
 */
export const GET: RequestHandler = async ({ url, fetch }) => {
	const q = url.searchParams.get('q')?.trim() ?? '';
	if (q.length < 2) return Response.json([]);
	const near = parseNear(url.searchParams.get('near'));

	const creds = { email: ONEMAP_EMAIL, password: ONEMAP_PASSWORD, token: ONEMAP_TOKEN };
	if (hasOneMapCredentials(creds)) {
		try {
			const token = await getOneMapToken(creds, fetch);
			const found = await oneMapSearch(q, fetch, token);
			if (found.length) return Response.json(found);
		} catch (e) {
			console.error('OneMap search failed, trying the address search:', e);
		}
	}

	if (ORS_API_KEY) {
		try {
			const found = await peliasSearch(q, ORS_API_KEY, fetch, near);
			if (found.length) return Response.json(found);
		} catch (e) {
			console.error('Address search failed, using presets:', e);
		}
	}

	const needle = q.toLowerCase();
	const presets: Place[] = PRESET_DESTINATIONS.filter((p) => p.name.toLowerCase().includes(needle));
	return Response.json(presets);
};

/** "103.96,1.34" → [103.96, 1.34], or undefined if it isn't a position in Singapore-ish range */
function parseNear(v: string | null): LngLat | undefined {
	const [lng, lat] = (v ?? '').split(',').map(Number);
	return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
		? [lng, lat]
		: undefined;
}
