import type { LngLat, Place } from '#lib/types.ts';
import { fetchWithRetry } from './retry.ts';

/**
 * Address search through OpenRouteService's geocoder (Pelias, run by HeiGIT), with
 * the same ORS_API_KEY as the routing. The backup for when OneMap can't be used: it
 * knows street addresses ("8 Somapah Road"), blocks ("201 Tampines Street 21"),
 * streets and named places, but not Singapore postal codes (only OneMap has those).
 *
 * Autocomplete is tried first (it's made for search-as-you-type and handles half-typed
 * words); a full search fills in when autocomplete finds nothing.
 */
const BASE = 'https://api.heigit.org/pelias/v1';

interface PeliasFeature {
	geometry: { coordinates: [number, number] };
	properties: { name?: string; label?: string; layer?: string; postalcode?: string };
}

/** whole areas, not somewhere you can start a ride from */
const TOO_BIG = new Set(['country', 'macroregion', 'region', 'county', 'locality', 'dependency']);

async function query(
	endpoint: 'autocomplete' | 'search',
	text: string,
	key: string,
	fetch: typeof globalThis.fetch,
	near?: LngLat
): Promise<Place[]> {
	const url = new URL(`${BASE}/${endpoint}`);
	url.searchParams.set('text', text);
	url.searchParams.set('boundary.country', 'SG');
	url.searchParams.set('size', '10');
	if (near) {
		// results near the rider rank first
		url.searchParams.set('focus.point.lon', String(near[0]));
		url.searchParams.set('focus.point.lat', String(near[1]));
	}
	const res = await fetchWithRetry(fetch, url, {
		headers: { Authorization: key },
		signal: AbortSignal.timeout(8_000)
	});
	if (!res.ok) throw new Error(`Address search ${res.status}: ${await res.text()}`);
	const data = (await res.json()) as { features?: PeliasFeature[] };

	const seen = new Set<string>();
	const places: Place[] = [];
	for (const f of data.features ?? []) {
		const p = f.properties;
		if (!p.name || TOO_BIG.has(p.layer ?? '')) continue;
		// "8 Somapah Road, Xilin, Singapore" → name "8 Somapah Road", address "Xilin, Singapore"
		const rest = (p.label ?? '').startsWith(p.name)
			? (p.label ?? '').slice(p.name.length).replace(/^,\s*/, '')
			: (p.label ?? '');
		const key = `${p.name}|${rest}`;
		// unit numbers ("01-204, 8 Somapah Road") are the same building for a ride
		if (seen.has(key) || /^#?\d+-\d+/.test(p.name)) continue;
		seen.add(key);
		places.push({
			name: p.name,
			address: rest || undefined,
			coord: f.geometry.coordinates
		});
	}
	return places;
}

export async function peliasSearch(
	text: string,
	key: string,
	fetch: typeof globalThis.fetch,
	near?: LngLat,
	limit = 8
): Promise<Place[]> {
	let places = await query('autocomplete', text, key, fetch, near);
	if (!places.length) places = await query('search', text, key, fetch, near);
	return places.slice(0, limit);
}
